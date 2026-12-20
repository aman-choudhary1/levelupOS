import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, startOfLocalDay, toLocalDate } from '@levelup/shared';
import { prisma } from '../src/db.js';
import { seedOwner } from '../src/services/seed.js';
import { createUser, login, resetDb, type Client } from './helpers.js';

const TZ = 'Asia/Kolkata';
const today = () => toLocalDate(new Date(), TZ);
const tomorrow = () => addDays(today(), 1);

describe('smart daily planner', () => {
  let c: Client;
  beforeEach(async () => {
    await resetDb();
    await createUser();
    c = await login();
  });

  it('plans tomorrow from real sources, applies idempotently and keeps fixed blocks', async () => {
    const t = tomorrow();
    await c.post('/tasks', { title: 'Write resume', dueDate: t, priority: 'HIGH', category: 'CAREER', estimatedMinutes: 45 });
    const fixedStart = new Date(startOfLocalDay(t, TZ).getTime() + 10 * 3600_000).toISOString();
    await c.post('/tasks', { title: 'Doctor visit', dueDate: t, plannedStart: fixedStart, estimatedMinutes: 60 });
    await c.post('/dsa-problems', { title: 'Two Sum', difficulty: 'EASY', patterns: ['Hashing'] });

    const preview = (await c.post('/day-plan/preview', { date: t })).body.data;
    expect(preview.mode).toBe('full');
    const keys = preview.blocks.map((b: { key: string }) => b.key);
    expect(keys.some((k: string) => k.startsWith('task:'))).toBe(true);
    expect(keys.some((k: string) => k.startsWith('dsa:'))).toBe(true);
    expect(preview.fixed.map((f: { title: string }) => f.title)).toContain('Doctor visit');
    // nothing overlaps the fixed 10:00–11:00 block (+10 min break)
    for (const b of preview.blocks) expect(b.end <= 600 || b.start >= 670).toBe(true);
    // all blocks are inside the default 07:00–22:30 window
    for (const b of preview.blocks) expect(b.start >= 420 && b.end <= 1350).toBe(true);

    const apply = async () => (await c.post('/day-plan/apply', { date: t, blocks: preview.blocks, totalCommitted: preview.totalCommitted })).body.data;
    const first = await apply();
    expect(first.created).toBeGreaterThan(0);
    const count1 = await prisma.task.count({ where: { autoPlanDate: new Date(`${t}T00:00:00Z`) } });
    const second = await apply();
    expect(second.replaced).toBe(count1);
    expect(await prisma.task.count({ where: { autoPlanDate: new Date(`${t}T00:00:00Z`) } })).toBe(count1);
    const resume = await prisma.task.findFirstOrThrow({ where: { title: 'Write resume' } });
    expect(resume.plannedStart).not.toBeNull();
    const plan = (await c.get(`/day-plan/${t}`)).body.data;
    expect(plan.replans).toBe(1);
    expect(plan.plannedMinutes).toBe(preview.totalCommitted);
  });

  it('includes the exam plan day, due revisions and the next playlist videos; done blocks are not re-planned', async () => {
    const u = await prisma.user.findFirstOrThrow();
    await seedOwner(u.id);
    const t = tomorrow();
    const exam = await prisma.roadmap.findFirstOrThrow({ where: { seedKey: 'cspdcl-programmer' } });
    await prisma.planDay.updateMany({ where: { roadmapId: exam.id, dayNumber: 1 }, data: { date: new Date(`${t}T00:00:00Z`), status: 'PENDING' } });
    await prisma.planDay.updateMany({ where: { roadmapId: exam.id, dayNumber: { gt: 1 } }, data: { status: 'DONE' } });
    const topic = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-01-topic-01' } });
    await c.patch(`/topics/${topic.id}`, { status: 'COMPLETED' }); // revision due tomorrow
    const p = await prisma.playlist.create({ data: { ownerId: u.id, youtubeId: 'PLx', title: 'SD course', url: 'https://www.youtube.com/playlist?list=PLx' } });
    await prisma.playlistVideo.createMany({ data: [0, 1, 2].map((i) => ({ playlistId: p.id, videoId: `v${i}`, position: i, title: `Video ${i}`, durationSeconds: 1500 })) });

    const preview = (await c.post('/day-plan/preview', { date: t })).body.data;
    const keys = preview.blocks.map((b: { key: string }) => b.key);
    // Day 1 = diagnostic + topic concepts/examples + adaptive MCQs + mistakes + general, all from the session breakdown
    expect(keys).toContain('revisions');
    expect(preview.totalCommitted).toBeLessThanOrEqual(preview.studyBudget);
    for (const prefix of ['exam-diagnostic:', 'exam-concept:', 'exam-examples:', 'exam-mcq:', 'exam-general:']) expect(keys.some((k: string) => k.startsWith(prefix))).toBe(true);
    const pl = [...preview.blocks,...preview.overflow].find((b: { key: string }) => b.key === 'playlist');
    expect(pl.title).toMatch(/2 videos/); // 2×25 min fits the 60-min daily playlist budget
    await c.post('/day-plan/apply', { date: t, blocks: preview.blocks, totalCommitted: preview.totalCommitted });

    // finish every generated practice block, then re-plan: practice must not come back
    await prisma.task.updateMany({ where: { autoKind: { startsWith: 'exam-mcq:' } }, data: { status: 'DONE', completedAt: new Date() } });
    const again = (await c.post('/day-plan/preview', { date: t })).body.data;
    const againKeys = again.blocks.map((b: { key: string }) => b.key);
    expect(againKeys.some((k: string) => k.startsWith('exam-mcq:'))).toBe(false);
    expect(againKeys.some((k: string) => k.startsWith('exam-concept:'))).toBe(true);
  });

  it('saves a custom goal and budgets the check-in without changing tomorrow',async()=>{
    const growth = {mode:'Explore',goal:'PostgreSQL',check:{date:today(),energy:'Minimum',minutes:90,outcome:'Explain query plans'}};
    expect((await c.patch('/settings',{preferences:{growth}})).status).toBe(200);
    const preview = (await c.post('/day-plan/preview',{date:today(),mode:'full'})).body.data;
    expect(preview.studyBudget).toBe(25);
    expect((await c.post('/day-plan/apply',{date:today(),blocks:preview.blocks,totalCommitted:26})).status).toBe(400);
    expect(preview.blocks).toMatchObject([{title:'Explain query plans',minutes:25}]);
    const future = (await c.post('/day-plan/preview',{date:tomorrow()})).body.data;
    expect(future.blocks).toEqual(expect.arrayContaining([expect.objectContaining({title:'Practise · PostgreSQL'})]));
  });

  it('refuses dates in the past and other owners’ tasks', async () => {
    expect((await c.post('/day-plan/preview', { date: addDays(today(), -1) })).status).toBe(400);
    await createUser('other@test.local', 'Other');
    const other = await login('other@test.local');
    const foreign = (await other.post('/tasks', { title: 'secret', dueDate: today() })).body.data;
    const res = await c.post('/day-plan/apply', {
      date: tomorrow(),
      totalCommitted: 30,
      blocks: [{ key: 'x', title: 'x', startAt: new Date().toISOString(), minutes: 30, kind: 'task', category: 'STUDY', priority: 50, taskId: foreign.id }],
    });
    expect(res.status).toBe(404);
  });
});

describe('shutdown, distractions and time audit', () => {
  let c: Client;
  beforeEach(async () => {
    await resetDb();
    await createUser();
    c = await login();
  });

  it('shutdown moves chosen tasks, clears generated leftovers, creates tomorrow’s top 3 and saves the journal', async () => {
    const d = today();
    const keep = (await c.post('/tasks', { title: 'Finish OS notes', dueDate: d, estimatedMinutes: 30 })).body.data;
    const stay = (await c.post('/tasks', { title: 'Leave me', dueDate: d })).body.data;
    await prisma.task.create({ data: { ownerId: keep.ownerId ?? (await prisma.user.findFirstOrThrow()).id, title: 'auto', dueDate: new Date(`${d}T00:00:00Z`), autoPlanDate: new Date(`${d}T00:00:00Z`), autoKind: 'revisions' } });
    const summary = (await c.get(`/shutdown/summary?date=${d}`)).body.data;
    expect(summary.open.length).toBe(3);
    expect(summary.open.find((t: { title: string }) => t.title === 'auto').auto).toBe(true);

    const r = (await c.post('/shutdown', { date: d, moveTaskIds: [keep.id], tomorrow: ['Mock test', 'DBMS revision'], highlights: 'Solved 3 problems', mood: 4, energy: 3 })).body.data;
    expect(r).toEqual({ moved: 1, cleared: 1, createdForTomorrow: 2 });
    expect((await prisma.task.findUniqueOrThrow({ where: { id: keep.id } })).dueDate?.toISOString().slice(0, 10)).toBe(tomorrow());
    expect((await prisma.task.findUniqueOrThrow({ where: { id: stay.id } })).dueDate?.toISOString().slice(0, 10)).toBe(d);
    expect(await prisma.task.count({ where: { tags: { has: 'top-3' }, dueDate: new Date(`${tomorrow()}T00:00:00Z`), priority: 'HIGH' } })).toBe(2);
    const review = await prisma.dailyReview.findFirstOrThrow();
    expect(review).toMatchObject({ highlights: 'Solved 3 problems', mood: 4, energy: 3, nextSteps: '1. Mock test\n2. DBMS revision' });
    expect((await c.get(`/day-plan/${d}`)).body.data.shutdownAt).not.toBeNull();
  });

  it('logs distractions against a session and reports them in the time audit with estimate accuracy', async () => {
    const d = today();
    const task = (await c.post('/tasks', { title: 'DP problems', dueDate: d, category: 'PRACTICE', estimatedMinutes: 30 })).body.data;
    const s = (await c.post('/study-sessions/start', { taskId: task.id, category: 'PRACTICE' })).body.data;
    expect((await c.post('/distractions', { kind: 'PHONE', sessionId: s.id })).status).toBe(201);
    await c.post('/distractions', { kind: 'PHONE' });
    const undo = (await c.post('/distractions', { kind: 'YOUTUBE' })).body.data;
    await c.del(`/distractions/${undo.id}`);
    // 60 real minutes for a 30-minute estimate
    await prisma.studySession.update({ where: { id: s.id }, data: { lastResumedAt: new Date(Date.now() - 60 * 60_000) } });
    await c.post(`/study-sessions/${s.id}/finish`);
    await c.patch(`/tasks/${task.id}`, { status: 'DONE' });

    const list = (await c.get('/distractions')).body.data;
    expect(list.byKind).toEqual([{ kind: 'PHONE', count: 2 }]);
    const audit = (await c.get(`/time-audit?from=${addDays(d, -6)}&to=${d}`)).body.data;
    const day = audit.days.find((x: { date: string }) => x.date === d);
    expect(day).toMatchObject({ plannedMinutes: 30, actualMinutes: 60, tasksPlanned: 1, tasksDone: 1, distractions: 2 });
    expect(audit.estimateAccuracy).toEqual([{ category: 'PRACTICE', tasks: 1, estimated: 30, actual: 60, ratio: 2 }]);
    expect(audit.underestimated[0]).toMatchObject({ title: 'DP problems', ratio: 2 });
    expect(audit.distractions.byKind[0]).toEqual({ kind: 'PHONE', count: 2 });
    expect(audit.totals.adherence).toBe(200);
    expect(audit.insights.some((i: { text: string }) => /practice tasks take 2×/.test(i.text))).toBe(true);
    expect(audit.insights.some((i: { text: string }) => /Biggest time-killer: phone/.test(i.text))).toBe(true);
  });

  it('dashboard suggests planning, and the time audit is empty-safe', async () => {
    const dash = (await c.get('/dashboard')).body.data;
    const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ }).format(new Date()));
    if (hour < 17) expect(dash.nextActions[0].id).toBe('plan');
    const audit = (await c.get(`/time-audit?from=${addDays(today(), -6)}&to=${today()}`)).body.data;
    expect(audit.totals).toMatchObject({ plannedMinutes: 0, actualMinutes: 0, adherence: null, distractions: 0 });
  });
});

describe('planner budget', () => {
  it('keeps oversized personal tasks intact in overflow and schedules work that fits', async () => {
    await resetDb();
    const u = await createUser();
    await prisma.user.update({ where: { id: u.id }, data: { dailyMinutes: 60 } });
    const c = await login();
    const t = tomorrow();
    await c.post('/tasks', { title: 'My big task', dueDate: t, category: 'STUDY', estimatedMinutes: 120 });
    await c.post('/dsa-problems', { title: 'Two Sum', difficulty: 'EASY', patterns: [] });
    const preview = (await c.post('/day-plan/preview', { date: t })).body.data;
    expect(preview.overflow).toEqual(expect.arrayContaining([expect.objectContaining({title:'My big task',minutes:120})]));
    expect(preview.blocks.some((b: {key:string}) => b.key.startsWith('dsa:'))).toBe(true);
    expect(preview.totalCommitted).toBeLessThanOrEqual(60);
  });
});
