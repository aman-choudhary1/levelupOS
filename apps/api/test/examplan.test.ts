import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, toLocalDate } from '@levelup/shared';
import { prisma } from '../src/db.js';
import { DATA_DIR, seedOwner } from '../src/services/seed.js';
import { createUser, login, resetDb, type Client } from './helpers.js';

const TZ = 'Asia/Kolkata';
const today = () => toLocalDate(new Date(), TZ);
const plan = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'exam-roadmap.json'), 'utf8'));
const syllabus = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'exam-syllabus.json'), 'utf8'));

async function seeded() {
  await resetDb();
  const u = await createUser();
  await seedOwner(u.id);
  const c = await login();
  const exam = await prisma.roadmap.findFirstOrThrow({ where: { seedKey: 'cspdcl-programmer' } });
  return { u, c, exam };
}
const dayRow = (roadmapId: string, n: number) => prisma.planDay.findFirstOrThrow({ where: { roadmapId, dayNumber: n }, include: { topics: { include: { topic: { select: { seedKey: true } } } } } });

describe('60-day plan data (manual mapping audit)', () => {
  it('has 40 learning, 6 checkpoint and 14 final days; diagnostic on day 1; checkpoints roughly weekly', () => {
    const by = (p: string) => plan.days.filter((d: { phase: string }) => d.phase === p).map((d: { day: number }) => d.day);
    expect(by('learning')).toHaveLength(40);
    expect(by('checkpoint')).toEqual([7, 14, 21, 28, 35, 42]);
    expect(by('final')).toEqual(Array.from({ length: 14 }, (_, i) => 47 + i));
    expect(plan.days[0]).toMatchObject({ day: 1, kind: 'diagnostic' });
    expect(plan.diagnostic.questionCount).toBe(50);
    expect(plan.days.filter((d: { kind: string }) => d.kind === 'mock')).toHaveLength(10);
  });

  it('every technical and general syllabus parent is mapped', () => {
    const tech = syllabus.subjects.filter((s: { section: string }) => s.section === 'technical').flatMap((s: { topics: { key: string }[] }) => s.topics.map((t) => t.key));
    const general = syllabus.subjects.filter((s: { section: string }) => s.section === 'general').flatMap((s: { topics: { key: string }[] }) => s.topics.map((t) => t.key));
    const core = plan.days.flatMap((d: { topics: string[] }) => d.topics);
    expect([...new Set(core)].sort()).toEqual([...tech].sort());
    expect([...new Set(plan.days.flatMap((d: { generalTopics: string[] }) => d.generalTopics))].sort()).toEqual(general.sort());
  });

  it('spot-checks reviewed mappings by stable topic id', () => {
    const day = (n: number) => plan.days.find((d: { day: number }) => d.day === n).topics;
    expect(day(1)).toEqual(['exam-subject-06-topic-01']); // C programming
    expect(day(2)).toContain('exam-subject-06-topic-05'); // C recursion
    expect(day(10)).toContain('exam-subject-01-topic-15'); // shortest paths/MST with union–find
    expect(day(25)).toContain('exam-subject-04-topic-04'); // subnetting and routing
  });

  it('seed rejects a plan with a duplicated or missing topic', async () => {
    await resetDb();
    const u = await createUser();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lu-plan-'));
    for (const f of fs.readdirSync(DATA_DIR)) fs.copyFileSync(path.join(DATA_DIR, f), path.join(dir, f));
    const broken = structuredClone(plan);
    broken.days[2].topics.push(broken.days[1].topics[0]); // duplicate
    broken.days[4].topics = []; // learning day without topics + missing topics
    fs.writeFileSync(path.join(dir, 'exam-roadmap.json'), JSON.stringify(broken));
    await expect(seedOwner(u.id, dir)).rejects.toThrow(/assignments differ|has no topics/);
    expect(await prisma.roadmap.count()).toBe(0);
  });
});

describe('seeding and migration preserve your progress', () => {
  it('links days by stable ids, then upgrades only pending, unedited days', async () => {
    const { u, exam } = await seeded();
    const d6 = await dayRow(exam.id, 6);
    expect(d6.topics.filter((l) => l.role === 'core').map((l) => l.topic.seedKey).sort()).toEqual(['exam-subject-01-topic-01', 'exam-subject-01-topic-02', 'exam-subject-01-topic-14']);
    expect(d6.topics.some((l) => l.role === 'general')).toBe(true);
    const d55 = await dayRow(exam.id, 59);
    expect(d55.topics.filter((l) => l.role === 'revision').length).toBe(18); // all general-section topics

    // Simulate an old (v1, index-mapped) database: wrong content on pending days, plus your own history.
    const stray = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-09-topic-03' } });
    const d10 = await dayRow(exam.id, 10);
    await prisma.planDayTopic.deleteMany({ where: { planDayId: d10.id } });
    await prisma.planDay.update({ where: { id: d10.id }, data: { title: 'OLD index-mapped day', phase: null, topics: { create: [{ topicId: stray.id }] } } });
    const d3 = await dayRow(exam.id, 3);
    await prisma.planDay.update({ where: { id: d3.id }, data: { status: 'DONE', completedAt: new Date(), title: 'Done under old plan' } });
    await prisma.planDayTopic.deleteMany({ where: { planDayId: d3.id } });
    await prisma.planDayTopic.create({ data: { planDayId: d3.id, topicId: stray.id } });
    const d5 = await dayRow(exam.id, 5);
    await prisma.planDay.update({ where: { id: d5.id }, data: { title: 'My own day 5', customized: true } });
    const topic = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-02-topic-03' } });
    await prisma.topic.update({ where: { id: topic.id }, data: { estimatedMinutes: 999, status: 'COMPLETED' } });
    const datesBefore = (await prisma.planDay.findMany({ where: { roadmapId: exam.id }, orderBy: { dayNumber: 'asc' } })).map((d) => d.date.toISOString());

    const second = await seedOwner(u.id);
    expect(second.planDays).toBe(0);
    const up10 = await dayRow(exam.id, 10);
    expect(up10.title).toBe('Graph traversal and graph algorithms');
    expect(up10.phase).toBe('learning');
    expect(up10.topics.filter((l) => l.role === 'core').map((l) => l.topic.seedKey).sort()).toEqual(['exam-subject-01-topic-09', 'exam-subject-01-topic-10', 'exam-subject-01-topic-15']);
    const keep3 = await dayRow(exam.id, 3);
    expect(keep3).toMatchObject({ status: 'DONE', title: 'Done under old plan' });
    expect(keep3.topics.map((l) => l.topic.seedKey)).toEqual(['exam-subject-09-topic-03']);
    expect((await dayRow(exam.id, 5)).title).toBe('My own day 5');
    expect(await prisma.topic.findUniqueOrThrow({ where: { id: topic.id } })).toMatchObject({ estimatedMinutes: 999, status: 'COMPLETED' });
    const datesAfter = (await prisma.planDay.findMany({ where: { roadmapId: exam.id }, orderBy: { dayNumber: 'asc' } })).map((d) => d.date.toISOString());
    expect(datesAfter).toEqual(datesBefore);
  });

  it('adds topic metadata, prerequisites, resources and question topics without overwriting yours', async () => {
    const { u } = await seeded();
    const cpu = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-02-topic-03' }, include: { prerequisites: { include: { prerequisite: true } }, resources: true } });
    expect(cpu).toMatchObject({ difficulty: 'HARD', estimatedMinutes: 90, officiallyVerified: false });
    expect(cpu.depth).toMatch(/Gantt/);
    expect(cpu.prerequisites.map((p) => p.prerequisite.seedKey)).toEqual(['exam-subject-02-topic-02']);
    expect(cpu.resources.some((r) => /Operating System Concepts/.test(r.title))).toBe(true);
    const q = await prisma.question.findFirstOrThrow({ where: { seedKey: 'starter-016' }, include: { topic: true } });
    expect(q.topic?.seedKey).toBe('exam-subject-01-topic-15'); // Kruskal → disjoint sets
    expect(await prisma.question.count({ where: { seedKey: { startsWith: 'starter-' }, topicId: null } })).toBe(0);
    // a topic you chose for a question is kept on re-seed
    const other = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-01-topic-01' } });
    await prisma.question.update({ where: { id: q.id }, data: { topicId: other.id } });
    const resBefore = await prisma.resource.count();
    await seedOwner(u.id);
    expect((await prisma.question.findUniqueOrThrow({ where: { id: q.id } })).topicId).toBe(other.id);
    expect(await prisma.resource.count()).toBe(resBefore);
  });
});

describe('plan engine API', () => {
  let c: Client;
  let examId: string;
  beforeEach(async () => {
    const s = await seeded();
    c = s.c;
    examId = s.exam.id;
  });

  it('returns sessions that fit the daily budget, and settings change start date, budget and exam date', async () => {
    let p = (await c.get('/exam/plan')).body.data;
    expect(p.structure).toEqual({ learning: 40, checkpoint: 6, final: 14 });
    expect(p.coverage.unscheduled).toBe(0);
    const day1 = p.days[0];
    expect(day1.breakdown.sessions[0].kind).toBe('diagnostic');
    for (const d of p.days) expect(d.breakdown.totalMinutes).toBeLessThanOrEqual(210);
    const d22 = p.days.find((d: { dayNumber: number }) => d.dayNumber === 18);
    expect(d22.breakdown.sessions.map((s: { kind: string }) => s.kind)).toEqual(expect.arrayContaining(['concept', 'examples', 'mcq', 'mistakes', 'general']));
    expect(d22.breakdown.sessions.find((s: { kind: string }) => s.kind === 'concept').items).toEqual(expect.arrayContaining(['FCFS', 'Round Robin']));

    const start = addDays(today(), 3);
    const examDate = addDays(start, 50); // earlier than the 60-day plan end
    const s = (await c.patch('/exam/plan/settings', { startDate: start, dailyMinutes: 150, examDate })).body.data;
    expect(s).toMatchObject({ planStart: start, planEnd: addDays(start, 59), budget: 150, examDate, examBufferDays: -9 });
    p = (await c.get('/exam/plan')).body.data;
    for (const d of p.days) expect(d.breakdown.totalMinutes).toBeLessThanOrEqual(150);
    expect((await c.patch('/exam/plan/settings', { dailyMinutes: 20 })).status).toBe(400);
  });

  it('mastery comes from test performance, not the checkbox; MCQ targets adapt', async () => {
    const t = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-01-topic-04' } }); // stacks
    await c.patch(`/topics/${t.id}`, { status: 'MASTERED' });
    let p = (await c.get('/exam/plan')).body.data;
    const find = () => p.days.find((d: { dayNumber: number }) => d.dayNumber === 8).topics.find((x: { id: string }) => x.id === t.id);
    expect(find().mastery).toBe('PRACTICE_PENDING');

    const questions = Array.from({ length: 10 }, (_, i) => ({ section: 'TECHNICAL', stem: `Stack question ${i}?`, options: ['a', 'b', 'c', 'd'], correctIndex: 0, topicKey: 'exam-subject-01-topic-04', reviewStatus: 'REVIEWED' }));
    await c.post('/questions/import', { preview: false, payload: { schemaVersion: 1, questions } });
    const take = async (correct: boolean) => {
      const test = (await c.post('/tests', { type: 'TOPIC', topicIds: [t.id], count: 10, durationMinutes: 10 })).body.data;
      const { id } = (await c.post(`/tests/${test.id}/attempts`)).body.data;
      const snap = (await prisma.testAttempt.findUniqueOrThrow({ where: { id } })).snapshot as { questions: { key: string; correctKey: string; topicId: string }[] };
      for (const q of snap.questions.filter((x) => x.topicId === t.id)) await c.put(`/attempts/${id}/answers/${q.key}`, { selectedOptionKey: correct ? q.correctKey : q.correctKey === 'A' ? 'B' : 'A' });
      await c.post(`/attempts/${id}/submit`);
    };
    await take(true);
    p = (await c.get('/exam/plan')).body.data;
    expect(find().mastery).toBe('PRACTICE_PENDING');
    await take(true);
    p = (await c.get('/exam/plan')).body.data;
    expect(find()).toMatchObject({ mastery: 'MASTERED', masteryAnswered: 20, masteryAccuracy: 100 });
    const mcq = p.days.find((d: { dayNumber: number }) => d.dayNumber === 8).breakdown.sessions.find((s: { kind: string }) => s.kind === 'mcq');
    expect(mcq.items.find((x: string) => x.startsWith('Stack'))).toMatch(/: 10 \(accuracy 100% — maintenance only\)/);

    await take(false);
    await take(false);
    p = (await c.get('/exam/plan')).body.data;
    expect(find().mastery).toBe('REVISION_REQUIRED');
    const perf = (await c.get('/exam/subject-performance')).body.data.find((s: { title: string }) => s.title === 'Data Structures & Algorithms');
    expect(perf).toMatchObject({ answered: 40, accuracy: 50, netPerQuestion: 0.38 });
    expect(perf.trend).toHaveLength(4);
  });

  it('reschedules missed days into checkpoints (history kept) or shifts the plan', async () => {
    // Day 1 done; days 2–4 missed (dates in the past)
    const days = await prisma.planDay.findMany({ where: { roadmapId: examId }, orderBy: { dayNumber: 'asc' } });
    const base = addDays(today(), -4);
    for (const d of days) await prisma.planDay.update({ where: { id: d.id }, data: { date: new Date(`${addDays(base, d.dayNumber - 1)}T00:00:00Z`) } });
    await prisma.planDay.update({ where: { id: days[0].id }, data: { status: 'DONE' } });
    const endBefore = addDays(base, 59);

    const preview = (await c.post('/exam/plan/reschedule', { strategy: 'absorb' })).body.data;
    expect(preview).toMatchObject({ applied: false, strategy: 'absorb', missed: 3, newEndDate: endBefore });
    expect(preview.absorbed.map((a: { dayNumber: number; intoDayNumber: number }) => [a.dayNumber, a.intoDayNumber])).toEqual([
      [2, 7],
      [3, 14],
      [4, 21],
    ]);
    await c.post('/exam/plan/reschedule', { strategy: 'absorb', apply: true });
    const d2 = await dayRow(examId, 2);
    expect(d2.status).toBe('SKIPPED');
    expect(d2.scheduleHistory).toEqual([expect.objectContaining({ intoDay: 7 })]);
    const cp1 = await dayRow(examId, 7);
    expect(cp1.topics.filter((l) => l.role === 'backlog').map((l) => [l.topic.seedKey, l.carriedFromDay])).toEqual(
      expect.arrayContaining([['exam-subject-06-topic-05', 2]]),
    );
    expect((await dayRow(examId, 1)).status).toBe('DONE');
    const p = (await c.get('/exam/plan')).body.data;
    const cpView = p.days.find((d: { dayNumber: number }) => d.dayNumber === 7);
    expect(cpView.breakdown.sessions.some((s: { kind: string; note?: string }) => s.kind === 'backlog' && s.note === 'Moved from Day 2')).toBe(true);
    expect(p.planEnd).toBe(endBefore);

    // A further missed checkpoint → shift strategy moves pending days, never the done/skipped ones
    await prisma.planDay.updateMany({ where: { roadmapId: examId, dayNumber: { in: [5, 6] } }, data: { status: 'DONE' } });
    await prisma.planDay.update({ where: { id: cp1.id }, data: { date: new Date(`${addDays(today(), -1)}T00:00:00Z`) } });
    const shift = (await c.post('/exam/plan/reschedule', { strategy: 'shift', apply: true })).body.data;
    expect(shift.applied).toBe(true);
    expect((await dayRow(examId, 7)).date.toISOString().slice(0, 10)).toBe(addDays(today(), 2));
    expect((await dayRow(examId, 1)).date.toISOString().slice(0, 10)).toBe(base);
  });

  it('builds a stratified diagnostic and an idempotent cumulative test on covered topics', async () => {
    const diag = (await c.post('/tests', { type: 'DIAGNOSTIC' })).body.data;
    const dq = await prisma.testQuestion.findMany({ where: { testId: diag.id }, include: { question: { include: { subject: true } } } });
    expect(dq).toHaveLength(50);
    expect(dq.filter((x) => x.question.section === 'GENERAL')).toHaveLength(10);
    expect(new Set(dq.filter((x) => x.question.section === 'TECHNICAL').map((x) => x.question.subjectId)).size).toBeGreaterThanOrEqual(10);
    expect(diag.durationSeconds).toBe(3600);
    expect((await c.post('/tests', { type: 'CUMULATIVE' })).status).toBe(400);

    const cp1 = await dayRow(examId, 7);
    const first = await c.post(`/exam/checkpoint/${cp1.id}/test`);
    expect(first.status).toBe(201);
    expect(first.body.data.type).toBe('CUMULATIVE');
    const again = await c.post(`/exam/checkpoint/${cp1.id}/test`);
    expect(again.body.data.id).toBe(first.body.data.id);
    const covered = new Set(
      (await prisma.planDayTopic.findMany({ where: { role: 'core', planDay: { roadmapId: examId, dayNumber: { lt: 7 } } } })).map((l) => l.topicId),
    );
    const tq = await prisma.testQuestion.findMany({ where: { testId: first.body.data.id }, include: { question: true } });
    for (const x of tq) if (x.question.section === 'TECHNICAL') expect(covered.has(x.question.topicId!)).toBe(true);
    expect(tq.some((x) => x.question.section === 'GENERAL')).toBe(true);
    const p = (await c.get('/exam/plan')).body.data;
    expect(p.days.find((d: { dayNumber: number }) => d.dayNumber === 7).checkpointTest.testId).toBe(first.body.data.id);
    // only checkpoint days can host a cumulative test
    expect((await c.post(`/exam/checkpoint/${(await dayRow(examId, 9)).id}/test`)).status).toBe(404);
  });

  it('official verification is an explicit owner action and full mocks keep the exam pattern', async () => {
    const t = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-03-topic-04' } });
    expect(t.officiallyVerified).toBe(false);
    await c.patch(`/topics/${t.id}/verification`, { officiallyVerified: true });
    expect((await prisma.topic.findUniqueOrThrow({ where: { id: t.id } })).officiallyVerified).toBe(true);
    expect(await prisma.topic.count({ where: { officiallyVerified: true } })).toBe(1);
    const res = await c.post('/tests', { type: 'FULL_MOCK' });
    expect(res.status).toBe(422); // starter bank is still DRAFT — never padded
    expect(res.body.error.details.technical.required).toBe(80);
  });
});
