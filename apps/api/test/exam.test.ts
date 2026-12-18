import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { createUser, login, resetDb, type Client } from './helpers.js';

function bank(technical: number, general: number, reviewStatus = 'REVIEWED') {
  const q = (section: string, i: number) => ({
    key: `${section}-${i}`,
    section,
    stem: `${section} question number ${i}?`,
    options: ['alpha', 'beta', 'gamma', 'delta'],
    correctIndex: i % 4,
    explanation: `Because option ${i % 4}.`,
    reviewStatus,
  });
  return {
    schemaVersion: 1,
    questions: [...Array.from({ length: technical }, (_, i) => q('TECHNICAL', i)), ...Array.from({ length: general }, (_, i) => q('GENERAL', i))],
  };
}

async function startFullMock(c: Client) {
  const test = await c.post('/tests', { type: 'FULL_MOCK' });
  expect(test.status).toBe(201);
  const attempt = await c.post(`/tests/${test.body.data.id}/attempts`);
  expect(attempt.status).toBe(201);
  return { testId: test.body.data.id as string, attemptId: attempt.body.data.id as string };
}

describe('assessment engine', () => {
  let c: Client;
  beforeEach(async () => {
    await resetDb();
    await createUser();
    c = await login();
  });

  it('import previews, rejects duplicates and invalid payloads', async () => {
    const preview = await c.post('/questions/import', { preview: true, payload: bank(3, 1) });
    expect(preview.body.data).toMatchObject({ preview: true, toCreate: 4, duplicates: 0 });
    expect(await prisma.question.count()).toBe(0);
    await c.post('/questions/import', { preview: false, payload: bank(3, 1) });
    const dup = await c.post('/questions/import', { preview: true, payload: bank(3, 1) });
    expect(dup.body.data).toMatchObject({ toCreate: 0, duplicates: 4 });
    const bad = await c.post('/questions/import', { preview: true, payload: { schemaVersion: 1, questions: [{ section: 'TECHNICAL', stem: 'abc?', options: ['a'], correctIndex: 0 }] } });
    expect(bad.status).toBe(400);
  });

  it('reports an insufficient bank instead of faking a full mock (80/20)', async () => {
    await c.post('/questions/import', { preview: false, payload: bank(79, 25) });
    const res = await c.post('/tests', { type: 'FULL_MOCK' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INSUFFICIENT_QUESTIONS');
    expect(res.body.error.details).toEqual({ technical: { available: 79, required: 80 }, general: { available: 25, required: 20 } });
    // drafts never count for a full mock
    await c.post('/questions/import', { preview: false, payload: { schemaVersion: 1, questions: [{ section: 'TECHNICAL', stem: 'draft only?', options: ['a', 'b'], correctIndex: 0, reviewStatus: 'DRAFT' }] } });
    expect((await c.post('/tests', { type: 'FULL_MOCK' })).status).toBe(422);
    const stats = (await c.get('/questions/stats')).body.data;
    expect(stats.fullMockReady).toBe(false);
  });

  it('full mock: 80/20 split, no answer key before submit, 88/7/5 = 86.25, idempotent submit', async () => {
    await c.post('/questions/import', { preview: false, payload: bank(90, 25) });
    const { attemptId } = await startFullMock(c);
    const attempt = (await c.get(`/attempts/${attemptId}`)).body.data;
    expect(attempt.questions).toHaveLength(100);
    expect(attempt.questions.filter((q: { section: string }) => q.section === 'TECHNICAL')).toHaveLength(80);
    expect(attempt.questions.filter((q: { section: string }) => q.section === 'GENERAL')).toHaveLength(20);
    expect(JSON.stringify(attempt)).not.toMatch(/correctKey|explanation|isCorrect/);
    expect(new Date(attempt.deadlineAt).getTime() - new Date(attempt.startedAt).getTime()).toBe(120 * 60 * 1000);
    // results are locked
    expect((await c.get(`/attempts/${attemptId}/results`)).status).toBe(409);

    const row = await prisma.testAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    const snap = row.snapshot as { questions: { key: string; correctKey: string }[] };
    const wrongOf = (k: string) => (['A', 'B', 'C', 'D'].find((x) => x !== k) as string);
    for (const [i, q] of snap.questions.entries()) {
      if (i < 88) await c.put(`/attempts/${attemptId}/answers/${q.key}`, { selectedOptionKey: q.correctKey });
      else if (i < 95) await c.put(`/attempts/${attemptId}/answers/${q.key}`, { selectedOptionKey: wrongOf(q.correctKey) });
      else if (i === 95) {
        // answered then cleared → stays unanswered (null)
        await c.put(`/attempts/${attemptId}/answers/${q.key}`, { selectedOptionKey: 'A' });
        await c.put(`/attempts/${attemptId}/answers/${q.key}`, { selectedOptionKey: null });
      }
    }
    const submit = await c.post(`/attempts/${attemptId}/submit`);
    expect(submit.body.data).toMatchObject({ score: 86.25, correct: 88, wrong: 7, skipped: 5, maxScore: 100 });
    const again = await c.post(`/attempts/${attemptId}/submit`);
    expect(again.body.data).toMatchObject({ score: 86.25, correct: 88, wrong: 7, skipped: 5 });
    // answers are frozen after submission
    expect((await c.put(`/attempts/${attemptId}/answers/q1`, { selectedOptionKey: 'A' })).status).toBe(409);
    const results = (await c.get(`/attempts/${attemptId}/results`)).body.data;
    expect(results.questions[0].correctKey).toBeDefined();
    expect(results.questions[0].explanation).toBeDefined();
    expect(results.bySection.find((s: { name: string }) => s.name === 'TECHNICAL').total).toBe(80);
    // wrong answers land in the mistake notebook exactly once
    expect(await prisma.mistake.count({ where: { attemptId } })).toBe(7);
  });

  it('all wrong = -25, all skipped = 0', async () => {
    await c.post('/questions/import', { preview: false, payload: bank(80, 20) });
    const a = await startFullMock(c);
    const snap = (await prisma.testAttempt.findUniqueOrThrow({ where: { id: a.attemptId } })).snapshot as { questions: { key: string; correctKey: string }[] };
    for (const q of snap.questions) await c.put(`/attempts/${a.attemptId}/answers/${q.key}`, { selectedOptionKey: q.correctKey === 'A' ? 'B' : 'A' });
    expect((await c.post(`/attempts/${a.attemptId}/submit`)).body.data.score).toBe(-25);
    const b = await startFullMock(c);
    expect((await c.post(`/attempts/${b.attemptId}/submit`)).body.data).toMatchObject({ score: 0, skipped: 100 });
  });

  it('server enforces the deadline and auto-submits', async () => {
    await c.post('/questions/import', { preview: false, payload: bank(5, 0) });
    const test = (await c.post('/tests', { type: 'CUSTOM', count: 5, durationMinutes: 1 })).body.data;
    const { id } = (await c.post(`/tests/${test.id}/attempts`)).body.data;
    await c.put(`/attempts/${id}/answers/q1`, { selectedOptionKey: 'A' });
    await prisma.testAttempt.update({ where: { id }, data: { deadlineAt: new Date(Date.now() - 60_000) } });
    const late = await c.put(`/attempts/${id}/answers/q2`, { selectedOptionKey: 'A' });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('DEADLINE_PASSED');
    const row = await prisma.testAttempt.findUniqueOrThrow({ where: { id }, include: { answers: true } });
    expect(row.status).toBe('SUBMITTED');
    expect(row.answers.map((a) => a.questionKey)).toEqual(['q1']);
  });

  it('snapshots are immutable after editing the source question; resume returns the same attempt', async () => {
    await c.post('/questions/import', { preview: false, payload: bank(2, 0) });
    const test = (await c.post('/tests', { type: 'CUSTOM', count: 2 })).body.data;
    const first = (await c.post(`/tests/${test.id}/attempts`)).body.data;
    const resume = (await c.post(`/tests/${test.id}/attempts`)).body.data;
    expect(resume).toEqual({ id: first.id, resumed: true });
    const before = (await c.get(`/attempts/${first.id}`)).body.data.questions[0].stem;
    const q = await prisma.question.findFirstOrThrow({ where: { stem: before } });
    await c.patch(`/questions/${q.id}`, { stem: 'Edited stem text?' });
    expect((await c.get(`/attempts/${first.id}`)).body.data.questions[0].stem).toBe(before);
  });

  it('weak topics come from real attempts only', async () => {
    expect((await c.get('/exam/weak-topics')).body.data).toEqual([]);
  });
});
