import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { resetEnglishSeedCache } from '../src/modules/english.js';
import { createUser, login, resetDb, type Client } from './helpers.js';

const TRANSCRIPT = 'Um, so basically I am a software developer. I built a web app for my college. Like, it helped students register for exams. I guess I learned a lot about databases and testing.';

describe('English & confidence', () => {
  let c: Client;
  beforeEach(async () => {
    await resetDb();
    resetEnglishSeedCache();
    await createUser();
    c = await login();
  });

  it('seeds starter questions and phrases once, spreads new phrases 6 per day', async () => {
    const o = await c.get('/english/overview');
    expect(o.status).toBe(200);
    expect(o.body.data.questions.total).toBeGreaterThanOrEqual(30);
    expect(o.body.data.phrases.due).toBe(6);
    expect(o.body.data.prompt).toMatchObject({ question: expect.any(String) });
    expect(o.body.data).toMatchObject({ streak: 0, practicedToday: false });
    resetEnglishSeedCache();
    await c.get('/english/questions');
    expect(await prisma.englishQuestion.count()).toBe(o.body.data.questions.total);
  });

  it('stores an attempt with server-computed metrics and score; updates streak and overview', async () => {
    const qs = (await c.get('/english/questions?category=intro')).body.data as { id: string }[];
    const res = await c.post('/english/attempts', { questionId: qs[0]!.id, durationSeconds: 20, transcript: TRANSCRIPT, rating: { fluency: 3, clarity: 4, confidence: 3, structure: 3 } });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ words: 33, wpm: 99, fillerCount: 3, hedgeCount: 1 });
    expect(res.body.data.score).toBeGreaterThan(0);
    expect(res.body.data.score).toBeLessThan(100);
    // Rating-only attempt (no transcript) still scores from the rating.
    const r2 = await c.post('/english/attempts', { durationSeconds: 60, rating: { fluency: 5, clarity: 5, confidence: 5, structure: 5 }, mode: 'free' });
    expect(r2.body.data).toMatchObject({ score: 100, wpm: 0 });

    const o = (await c.get('/english/overview')).body.data;
    expect(o).toMatchObject({ streak: 1, practicedToday: true, totals: { attempts: 2 } });
    // An unscorable attempt (no transcript, no rating) is counted as practice but not in averages.
    await c.post('/english/attempts', { durationSeconds: 30, mode: 'mock' });
    const o2 = (await c.get('/english/overview')).body.data;
    expect(o2.totals.attempts).toBe(3);
    expect(o2.recent).toHaveLength(2);
    expect(o2.averages.score).toBe(o.averages.score);
    expect(o.last30.at(-1).attempts).toBe(2);
    const q = ((await c.get('/english/questions?category=intro')).body.data as { id: string; _count: { attempts: number }; lastScore: number }[]).find((x) => x.id === qs[0]!.id)!;
    expect(q._count.attempts).toBe(1);
    expect(q.lastScore).toBe(res.body.data.score);
    expect(o.prompt.id).not.toBe(qs[0]!.id);
  });

  it('prepared answers, custom questions, mock sets', async () => {
    const mine = await c.post('/english/questions', { question: 'Why did you choose computer science?', framework: 'PREP' });
    expect(mine.status).toBe(201);
    const p = await c.patch(`/english/questions/${mine.body.data.id}`, { answer: '**Point:** I love building things', ready: true });
    expect(p.body.data).toMatchObject({ ready: true, customized: true });
    const mock = (await c.get('/english/mock?count=5')).body.data;
    expect(mock.questions).toHaveLength(5);
    expect(mock.questions[0].category).toBe('intro');
    expect(new Set(mock.questions.map((q: { id: string }) => q.id)).size).toBe(5);
    await c.post('/english/attempts', { questionId: mock.questions[1].id, mode: 'mock', mockId: mock.mockId, durationSeconds: 30, transcript: TRANSCRIPT });
    expect((await c.get(`/english/attempts?mockId=${mock.mockId}`)).body.data).toHaveLength(1);
  });

  it('phrase reviews follow 1/3/7/15/30 days; custom phrases are due tomorrow', async () => {
    const due = (await c.get('/english/phrases?scope=due')).body.data as { id: string; dueDate: string }[];
    expect(due).toHaveLength(6);
    const today = due[0]!.dueDate;
    const r = await c.post(`/english/phrases/${due[0]!.id}/review`, { grade: 'good' });
    expect(r.body.data).toMatchObject({ intervalIndex: 1, reviewCount: 1 });
    expect(Date.parse(r.body.data.dueDate) - Date.parse(today)).toBe(3 * 864e5);
    const again = await c.post(`/english/phrases/${due[1]!.id}/review`, { grade: 'again' });
    expect(Date.parse(again.body.data.dueDate) - Date.parse(today)).toBe(864e5);
    const mine = await c.post('/english/phrases', { kind: 'word', text: 'meticulous', meaning: 'very careful' });
    expect(Date.parse(mine.body.data.dueDate) - Date.parse(today)).toBe(864e5);
    expect((await c.get('/english/phrases?scope=due')).body.data).toHaveLength(4);
  });

  it('AI feedback previews without a key and refuses to send; other owners cannot touch data; plan suggests practice', async () => {
    const pv = await c.post('/english/feedback', { question: 'Tell me about yourself.', transcript: TRANSCRIPT });
    expect(pv.body.data).toMatchObject({ preview: true });
    expect(pv.body.data.user).toContain('software developer');
    const send = await c.post('/english/feedback', { question: 'x', transcript: TRANSCRIPT, confirmed: true });
    expect([503, 200]).toContain(send.status);

    const qs = (await c.get('/english/questions')).body.data as { id: string }[];
    await createUser('other@test.local', 'Other');
    const other = await login('other@test.local');
    expect((await other.patch(`/english/questions/${qs[0]!.id}`, { ready: true })).status).toBe(404);
    expect((await other.post('/english/attempts', { questionId: qs[0]!.id, durationSeconds: 10 })).status).toBe(404);

    const plan = await c.post('/day-plan/preview', { mode: 'full' });
    expect(plan.status).toBe(200);
    expect(JSON.stringify(plan.body.data)).toContain('English: answer one interview question');
    await c.post('/english/attempts', { durationSeconds: 60, mode: 'free', transcript: TRANSCRIPT });
    const after = await c.post('/day-plan/preview', { mode: 'full' });
    expect(JSON.stringify(after.body.data)).not.toContain('English: answer one interview question');
  });
});
