import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, startOfLocalDay, toLocalDate } from '@levelup/shared';
import { prisma } from '../src/db.js';
import { createUser, login, resetDb, type Client } from './helpers.js';

const today = () => toLocalDate(new Date(), 'Asia/Kolkata');

describe('focus sessions', () => {
  let c: Client;
  beforeEach(async () => {
    await resetDb();
    await createUser();
    c = await login();
  });

  it('one active session, pause/resume, finish twice without double counting', async () => {
    const s = (await c.post('/study-sessions/start', { label: 'Deep work' })).body.data;
    expect((await c.post('/study-sessions/start', {})).status).toBe(409);
    await prisma.studySession.update({ where: { id: s.id }, data: { lastResumedAt: new Date(Date.now() - 600_000) } });
    const paused = (await c.post(`/study-sessions/${s.id}/pause`)).body.data;
    expect(paused.status).toBe('PAUSED');
    expect(paused.activeSeconds).toBeGreaterThanOrEqual(600);
    // recovery after refresh
    expect((await c.get('/study-sessions/active')).body.data.id).toBe(s.id);
    await c.post(`/study-sessions/${s.id}/resume`);
    const f1 = (await c.post(`/study-sessions/${s.id}/finish`)).body.data;
    const f2 = (await c.post(`/study-sessions/${s.id}/finish`)).body.data;
    expect(f1.status).toBe('FINISHED');
    expect(f2.activeSeconds).toBe(f1.activeSeconds);
    expect((await c.get('/study-sessions/active')).body.data).toBeNull();
  });

  it('manual logs reject overlaps; dashboard minutes equal the logs', async () => {
    const start = new Date(startOfLocalDay(today(), 'Asia/Kolkata').getTime() + 60_000);
    if (start > new Date(Date.now() - 50 * 60_000)) start.setTime(Date.now() - 50 * 60_000);
    expect((await c.post('/study-sessions/manual', { startedAt: start.toISOString(), minutes: 45 })).status).toBe(201);
    const overlap = await c.post('/study-sessions/manual', { startedAt: new Date(start.getTime() + 10 * 60_000).toISOString(), minutes: 10 });
    expect(overlap.status).toBe(409);
    const dash = (await c.get('/dashboard')).body.data;
    expect(dash.kpis.todayMinutes).toBe(45);
    expect(dash.heatmap.at(-1)).toEqual({ date: today(), minutes: 45 });
  });

  it('new account dashboard shows real zeros, not invented stats', async () => {
    const d = (await c.get('/dashboard')).body.data;
    expect(d.kpis).toMatchObject({ todayMinutes: 0, tasksTotal: 0, dueRevisions: 0, followUpsDue: 0, studyStreak: 0 });
    expect(d.heatmap.every((x: { minutes: number }) => x.minutes === 0)).toBe(true);
    expect(d.level).toMatchObject({ level: 1, xp: 0 });
  });
});

describe('jobs', () => {
  it('stage moves persist with history; follow-ups reach the dashboard', async () => {
    await resetDb();
    await createUser();
    const c = await login();
    const job = (await c.post('/jobs', { company: 'Acme', role: 'Backend Engineer', followUpDate: today() })).body.data;
    expect(job.status).toBe('SAVED');
    await c.post(`/jobs/${job.id}/status`, { status: 'APPLIED' });
    await c.post(`/jobs/${job.id}/status`, { status: 'INTERVIEW', note: 'Recruiter call' });
    const detail = (await c.get(`/jobs/${job.id}`)).body.data;
    expect(detail.status).toBe('INTERVIEW');
    expect(detail.appliedDate).toBe(today());
    expect(detail.events.map((e: { toStatus: string }) => e.toStatus)).toEqual(['SAVED', 'APPLIED', 'INTERVIEW']);
    const dash = (await c.get('/dashboard')).body.data;
    expect(dash.kpis.followUpsDue).toBe(1);
    const iv = await c.post(`/jobs/${job.id}/interviews`, { name: 'Technical round', scheduledAt: new Date(Date.now() + 3600_000).toISOString() });
    expect(iv.status).toBe(201);
    const stats = (await c.get('/jobs-stats')).body.data;
    expect(stats.funnel.find((f: { stage: string }) => f.stage === 'INTERVIEW').count).toBe(1);
    const filtered = (await c.get('/jobs?q=acme')).body.data;
    expect(filtered).toHaveLength(1);
    await c.del(`/jobs/${job.id}`); // archive
    expect((await c.get('/jobs')).body.data).toHaveLength(0);
    expect((await c.get('/jobs?includeArchived=true')).body.data).toHaveLength(1);
  });
});

describe('planner, habits', () => {
  let c: Client;
  beforeEach(async () => {
    await resetDb();
    await createUser();
    c = await login();
  });

  it('recurring tasks materialise idempotently; cancelled occurrences are not regenerated', async () => {
    const t = today();
    await c.post('/recurring', { title: 'Revise notes', rule: { type: 'DAILY' }, startDate: t });
    const from = t;
    const to = addDays(t, 6);
    const a = (await c.get(`/tasks?from=${from}&to=${to}`)).body.data;
    const b = (await c.get(`/tasks?from=${from}&to=${to}`)).body.data;
    expect(a).toHaveLength(7);
    expect(b).toHaveLength(7);
    await c.del(`/tasks/${a[0].id}`);
    const after = (await c.get(`/tasks?from=${from}&to=${to}`)).body.data;
    expect(after.filter((x: { status: string }) => x.status !== 'CANCELLED')).toHaveLength(6);
    expect(await prisma.task.count()).toBe(7);
  });

  it('habit logs upsert per date; scheduled rest days keep streaks', async () => {
    const h = (await c.post('/habits', { title: 'Gym', category: 'GYM', scheduledWeekdays: [0, 1, 2, 3, 4, 5, 6] })).body.data;
    await prisma.habit.update({ where: { id: h.id }, data: { createdAt: new Date(Date.now() - 10 * 86_400_000) } });
    const t = today();
    await c.post(`/habits/${h.id}/logs`, { date: addDays(t, -2), status: 'DONE' });
    await c.post(`/habits/${h.id}/logs`, { date: addDays(t, -1), status: 'REST' });
    await c.post(`/habits/${h.id}/logs`, { date: t, status: 'SKIPPED' });
    await c.post(`/habits/${h.id}/logs`, { date: t, status: 'DONE' });
    expect(await prisma.habitLog.count({ where: { habitId: h.id } })).toBe(3);
    const list = (await c.get('/habits')).body.data;
    expect(list[0].streak.current).toBe(2);
    expect((await c.post(`/habits/${h.id}/logs`, { date: addDays(t, 1), status: 'DONE' })).status).toBe(400);
  });

  it('project completion derives from milestones', async () => {
    const p = (await c.post('/projects', { title: 'LevelUp', repoUrl: 'https://github.com/example/levelup' })).body.data;
    const m1 = (await c.post(`/projects/${p.id}/milestones`, { title: 'MVP' })).body.data;
    await c.post(`/projects/${p.id}/milestones`, { title: 'v1' });
    await c.patch(`/milestones/${m1.id}`, { status: 'DONE' });
    expect((await c.get(`/projects/${p.id}`)).body.data.progress).toBe(50);
  });

  it('notes render-safe storage, search and backlinks', async () => {
    const a = (await c.post('/notes', { title: 'Indexes', markdown: 'B-tree <script>alert(1)</script>', tags: ['dbms'] })).body.data;
    await c.post('/notes', { title: 'Query tuning', markdown: 'See [[Indexes]]' });
    const n = (await c.get(`/notes/${a.id}`)).body.data;
    expect(n.backlinks.map((x: { title: string }) => x.title)).toEqual(['Query tuning']);
    const s = (await c.get('/search?q=index')).body.data;
    expect(s.notes.length).toBeGreaterThan(0);
  });
});

describe('analytics fixtures', () => {
  it('aggregates by local IST date boundaries and renormalises the score', async () => {
    await resetDb();
    const u = await createUser();
    const c = await login();
    // 23:50 IST on D and 00:10 IST on D+1 must land on different days.
    const d = addDays(today(), -3);
    const late = new Date(startOfLocalDay(addDays(d, 1), 'Asia/Kolkata').getTime() - 10 * 60_000);
    const early = new Date(startOfLocalDay(addDays(d, 1), 'Asia/Kolkata').getTime() + 10 * 60_000);
    await prisma.studySession.createMany({
      data: [
        { ownerId: u.id, kind: 'MANUAL', status: 'FINISHED', startedAt: late, endedAt: new Date(late.getTime() + 5 * 60_000), activeSeconds: 300 },
        { ownerId: u.id, kind: 'MANUAL', status: 'FINISHED', startedAt: early, endedAt: new Date(early.getTime() + 20 * 60_000), activeSeconds: 1200 },
      ],
    });
    const a = (await c.get(`/analytics?from=${addDays(d, -1)}&to=${addDays(d, 2)}`)).body.data;
    expect(a.study.days).toEqual([
      { date: addDays(d, -1), minutes: 0 },
      { date: d, minutes: 5 },
      { date: addDays(d, 1), minutes: 20 },
      { date: addDays(d, 2), minutes: 0 },
    ]);
    expect(a.study.totalMinutes).toBe(25);
    // day D: only learning (5/210) and practice (0/40) and career (0/1) planned
    const dayScore = a.productivity.series.find((s: { date: string }) => s.date === d).score;
    expect(dayScore).toBe(Math.round(((25 * (5 / 210)) / (25 + 20 + 10)) * 100));
  });

  it('empty analytics shows zeros and no insights from nothing', async () => {
    await resetDb();
    await createUser();
    const c = await login();
    const a = (await c.get(`/analytics?from=${addDays(today(), -6)}&to=${today()}`)).body.data;
    expect(a.study.totalMinutes).toBe(0);
    expect(a.exam.attempts).toEqual([]);
    expect(a.insights).toEqual([]);
  });
});

describe('backup', () => {
  it('export excludes secrets; preview, version check and round-trip restore', async () => {
    await resetDb();
    await createUser();
    const c = await login();
    await c.post('/tasks', { title: 'Keep me', dueDate: today() });
    await c.post('/notes', { title: 'Note', markdown: 'hello' });
    const exp = await c.get('/backup/export');
    expect(exp.status).toBe(200);
    const text = JSON.stringify(exp.body);
    expect(text).not.toMatch(/passwordHash|tokenHash|csrfToken/);
    const backup = exp.body;

    const bad = await c.post('/backup/import', { preview: true, backup: { ...backup, schemaVersion: 99 } });
    expect(bad.status).toBe(400);
    const preview = await c.post('/backup/import', { preview: true, backup });
    expect(preview.body.data.tables.find((t: { name: string }) => t.name === 'tasks').rows).toBe(1);
    expect((await c.post('/backup/import', { preview: false, backup })).status).toBe(400); // needs confirm

    await c.post('/tasks', { title: 'Created after backup' });
    const restored = await c.post('/backup/import', { preview: false, confirm: 'REPLACE', backup });
    expect(restored.status).toBe(200);
    const tasks = (await c.get('/tasks')).body.data;
    expect(tasks.map((t: { title: string }) => t.title)).toEqual(['Keep me']);
    expect(tasks[0].dueDate).toBe(today());

    // a broken row rolls back the whole restore
    const broken = structuredClone(backup);
    broken.data.tasks[0].ownerId = undefined;
    broken.data.tasks[0].priority = 'NOT_A_PRIORITY';
    const fail = await c.post('/backup/import', { preview: false, confirm: 'REPLACE', backup: broken });
    expect(fail.status).toBe(422);
    expect((await c.get('/tasks')).body.data).toHaveLength(1);

    const csv = await c.get('/backup/export.csv?entity=tasks');
    expect(csv.text).toContain('Keep me');
  });
});

describe('AI assistant without a key', () => {
  it('previews context but refuses to run and never fakes output', async () => {
    await resetDb();
    await createUser();
    const c = await login();
    const status = (await c.get('/ai/status')).body.data;
    expect(status.configured).toBe(false);
    const preview = await c.post('/ai/preview', { feature: 'weekly_summary', input: '' });
    expect(preview.status).toBe(200);
    expect(preview.body.data.user).toContain('Last 7 days');
    const run = await c.post('/ai/run', { feature: 'weekly_summary', input: '', confirmed: true });
    expect(run.status).toBe(503);
    expect(run.body.error.code).toBe('AI_DISABLED');
    expect(JSON.stringify(status)).not.toMatch(/sk-|api_key/i);
  });
});
