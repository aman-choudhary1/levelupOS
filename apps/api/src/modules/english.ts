/**
 * English & confidence for interviews: question bank with prepared answers, speaking attempts
 * (transcript metrics are recomputed on the server), mock interview sets, phrase reviews and
 * optional AI feedback (preview first; nothing is sent without confirmation).
 */
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import {
  addDays,
  analyzeSpeech,
  createEnglishQuestionSchema,
  createPhraseSchema,
  createSpeakingAttemptSchema,
  dateOnly,
  englishFeedbackSchema,
  nextPhraseReview,
  practiceScore,
  practiceStreak,
  reviewPhraseSchema,
  toDbDate,
  toLocalDate,
  updateEnglishQuestionSchema,
  updatePhraseSchema,
  type SelfRating,
} from '@levelup/shared';
import { prisma } from '../db.js';
import { aiConfigured, env } from '../env.js';
import { AppError, body, notFound, ok, param, query } from '../lib/http.js';
import { aiLimiter, ownerId, tz } from '../middleware.js';
import { DATA_DIR } from '../services/seed.js';
import { callProvider, usageToday } from '../services/ai.js';

const starterSchema = z.object({
  schemaVersion: z.literal(1),
  questions: z.array(z.object({ key: z.string(), category: z.string(), framework: z.string(), question: z.string(), tips: z.string().optional() })),
  phrases: z.array(z.object({ key: z.string(), kind: z.string(), text: z.string(), meaning: z.string().optional(), example: z.string().optional() })),
});
type Starter = z.infer<typeof starterSchema>;
let starter: Starter | null = null;
const loadStarter = (dir = DATA_DIR): Starter => {
  if (starter) return starter;
  const file = path.join(dir, 'english-starter.json');
  starter = fs.existsSync(file) ? starterSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8'))) : { schemaVersion: 1, questions: [], phrases: [] };
  return starter;
};

const seeded = new Set<string>();
/** Add the starter questions and phrases once per owner (idempotent; never overwrites your edits). New phrases are spread 6 per day. */
export async function ensureEnglishSeed(owner: string, zone: string) {
  if (seeded.has(owner)) return;
  const s = loadStarter();
  const today = toLocalDate(new Date(), zone);
  const have = new Set((await prisma.englishPhrase.findMany({ where: { ownerId: owner, seedKey: { not: null } }, select: { seedKey: true } })).map((p) => p.seedKey));
  const fresh = s.phrases.filter((p) => !have.has(p.key));
  await prisma.$transaction([
    prisma.englishQuestion.createMany({
      data: s.questions.map((q) => ({ ownerId: owner, seedKey: q.key, category: q.category, framework: q.framework, question: q.question, tips: q.tips ?? null })),
      skipDuplicates: true,
    }),
    prisma.englishPhrase.createMany({
      data: fresh.map((p, i) => ({ ownerId: owner, seedKey: p.key, kind: p.kind, text: p.text, meaning: p.meaning ?? null, example: p.example ?? null, dueDate: toDbDate(addDays(today, Math.floor(i / 6))) })),
      skipDuplicates: true,
    }),
  ]);
  seeded.add(owner);
}
/** Tests reset the database between cases. */
export const resetEnglishSeedCache = () => seeded.clear();

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function shapeAttempt(input: z.infer<typeof createSpeakingAttemptSchema>) {
  const m = analyzeSpeech(input.transcript, input.durationSeconds);
  const rating = (input.rating ?? null) as SelfRating | null;
  const { score } = practiceScore(input.transcript.trim() ? m : null, rating);
  return { m, rating, score };
}

export function englishRoutes() {
  const r = Router();

  r.get('/english/overview', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    await ensureEnglishSeed(owner, zone);
    const today = toLocalDate(new Date(), zone);
    const since = new Date(Date.now() - 400 * 864e5);
    const [attempts, questions, phrasesDue, phrasesTotal] = await Promise.all([
      prisma.speakingAttempt.findMany({ where: { ownerId: owner, createdAt: { gte: since } }, orderBy: { createdAt: 'asc' }, select: { createdAt: true, durationSeconds: true, score: true, wpm: true, fillersPerMinute: true, rating: true, questionId: true } }),
      prisma.englishQuestion.findMany({ where: { ownerId: owner, archivedAt: null }, select: { id: true, category: true, ready: true, question: true, framework: true, tips: true, _count: { select: { attempts: true } } } }),
      prisma.englishPhrase.count({ where: { ownerId: owner, archivedAt: null, dueDate: { lte: toDbDate(today) } } }),
      prisma.englishPhrase.count({ where: { ownerId: owner, archivedAt: null } }),
    ]);
    const days = attempts.map((a) => toLocalDate(a.createdAt, zone));
    const byDay = new Map<string, { minutes: number; attempts: number }>();
    attempts.forEach((a, i) => {
      const d = byDay.get(days[i]!) ?? { minutes: 0, attempts: 0 };
      d.minutes += a.durationSeconds / 60;
      d.attempts++;
      byDay.set(days[i]!, d);
    });
    const last30 = Array.from({ length: 30 }, (_, i) => {
      const date = addDays(today, i - 29);
      const d = byDay.get(date);
      return { date, minutes: Math.round((d?.minutes ?? 0) * 10) / 10, attempts: d?.attempts ?? 0 };
    });
    const cats = new Map<string, { category: string; total: number; ready: number; practiced: number }>();
    for (const q of questions) {
      const c = cats.get(q.category) ?? { category: q.category, total: 0, ready: 0, practiced: 0 };
      c.total++;
      if (q.ready) c.ready++;
      if (q._count.attempts) c.practiced++;
      cats.set(q.category, c);
    }
    // Prompt of the day: the least-practised question; stable for the day.
    const minCount = Math.min(...questions.map((q) => q._count.attempts), Infinity);
    const pool = questions.filter((q) => q._count.attempts === minCount).sort((a, b) => hash(today + a.id) - hash(today + b.id));
    const prompt = pool[0] ?? null;
    // Only attempts that could be scored (a transcript or a self-rating) count towards scores and trends.
    const scored = attempts.filter((a) => a.wpm > 0 || a.rating);
    const recent = scored.slice(-20).map((a, i, arr) => ({
      date: toLocalDate(a.createdAt, zone),
      score: a.score,
      wpm: a.wpm,
      fillersPerMinute: a.fillersPerMinute,
      confidence: (a.rating as SelfRating | null)?.confidence ?? null,
      n: scored.length - arr.length + i + 1,
    }));
    const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);
    const lastN = scored.slice(-10);
    const prevN = scored.slice(-20, -10);
    ok(res, {
      today,
      streak: practiceStreak([...new Set(days)], today),
      practicedToday: byDay.has(today),
      todayMinutes: Math.round((byDay.get(today)?.minutes ?? 0) * 10) / 10,
      totals: { attempts: attempts.length, minutes: Math.round(attempts.reduce((s, a) => s + a.durationSeconds, 0) / 60) },
      averages: {
        score: avg(lastN.map((a) => a.score)),
        scoreBefore: avg(prevN.map((a) => a.score)),
        wpm: avg(lastN.filter((a) => a.wpm).map((a) => a.wpm)),
        fillersPerMinute: avg(lastN.filter((a) => a.wpm).map((a) => a.fillersPerMinute)),
      },
      last30,
      recent,
      questions: { total: questions.length, ready: questions.filter((q) => q.ready).length, byCategory: [...cats.values()] },
      phrases: { due: phrasesDue, total: phrasesTotal },
      prompt: prompt && { id: prompt.id, question: prompt.question, category: prompt.category, framework: prompt.framework, tips: prompt.tips },
    });
  });

  /* ── questions & prepared answers ── */
  r.get('/english/questions', async (req, res) => {
    const owner = ownerId(req);
    await ensureEnglishSeed(owner, tz(req));
    const q = query(req, z.object({ category: z.string().max(30).optional(), includeArchived: z.enum(['true', 'false']).optional() }));
    const list = await prisma.englishQuestion.findMany({
      where: { ownerId: owner, ...(q.includeArchived === 'true' ? {} : { archivedAt: null }), ...(q.category ? { category: q.category } : {}) },
      orderBy: [{ favorite: 'desc' }, { createdAt: 'asc' }, { seedKey: 'asc' }],
      include: { attempts: { orderBy: { createdAt: 'desc' }, take: 20, select: { score: true, createdAt: true } }, _count: { select: { attempts: true } } },
    });
    ok(
      res,
      list.map(({ attempts, ...x }) => ({ ...x, lastScore: attempts[0]?.score ?? null, bestScore: attempts.length ? Math.max(...attempts.map((a) => a.score)) : null, lastPracticedAt: attempts[0]?.createdAt ?? null })),
    );
  });

  r.post('/english/questions', async (req, res) => {
    const input = body(req, createEnglishQuestionSchema);
    ok(res, await prisma.englishQuestion.create({ data: { ownerId: ownerId(req), ...input, tips: input.tips ?? null, customized: true } }), 201);
  });

  r.patch('/english/questions/:id', async (req, res) => {
    const owner = ownerId(req);
    const q = await prisma.englishQuestion.findFirst({ where: { id: param(req), ownerId: owner } });
    if (!q) throw notFound('Question');
    const { archived, ...input } = body(req, updateEnglishQuestionSchema);
    const data: Prisma.EnglishQuestionUpdateInput = { ...input, customized: true };
    if (archived !== undefined) data.archivedAt = archived ? new Date() : null;
    ok(res, await prisma.englishQuestion.update({ where: { id: q.id }, data }));
  });

  /** A mock interview set: one introduction first, then a spread of other categories. */
  r.get('/english/mock', async (req, res) => {
    const owner = ownerId(req);
    await ensureEnglishSeed(owner, tz(req));
    const { count, focus } = query(req, z.object({ count: z.coerce.number().int().min(3).max(10).default(5), focus: z.string().max(30).optional() }));
    const all = await prisma.englishQuestion.findMany({ where: { ownerId: owner, archivedAt: null }, select: { id: true, question: true, category: true, framework: true, tips: true } });
    const shuffled = [...all].sort(() => Math.random() - 0.5);
    const intro = shuffled.find((q) => q.category === 'intro');
    const rest = shuffled.filter((q) => q !== intro && (!focus || q.category === focus));
    const picked: typeof all = intro ? [intro] : [];
    const used = new Set<string>();
    // Round-robin over categories so one mock covers different kinds of questions.
    while (picked.length < count && rest.length) {
      const i = rest.findIndex((q) => !used.has(q.category));
      const [q] = rest.splice(i >= 0 ? i : 0, 1);
      used.add(q!.category);
      if (used.size >= 6) used.clear();
      picked.push(q!);
    }
    ok(res, { mockId: `mock-${Date.now().toString(36)}`, questions: picked });
  });

  /* ── speaking attempts ── */
  r.get('/english/attempts', async (req, res) => {
    const q = query(req, z.object({ questionId: z.string().uuid().optional(), mockId: z.string().max(60).optional(), limit: z.coerce.number().int().min(1).max(200).default(50) }));
    ok(
      res,
      await prisma.speakingAttempt.findMany({
        where: { ownerId: ownerId(req), ...(q.questionId ? { questionId: q.questionId } : {}), ...(q.mockId ? { mockId: q.mockId } : {}) },
        orderBy: { createdAt: 'desc' },
        take: q.limit,
        include: { question: { select: { id: true, question: true, category: true } } },
      }),
    );
  });

  r.post('/english/attempts', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createSpeakingAttemptSchema);
    if (input.questionId && !(await prisma.englishQuestion.count({ where: { id: input.questionId, ownerId: owner } }))) throw notFound('Question');
    const { m, rating, score } = shapeAttempt(input);
    const created = await prisma.speakingAttempt.create({
      data: {
        ownerId: owner,
        questionId: input.questionId ?? null,
        mode: input.mode,
        mockId: input.mockId ?? null,
        durationSeconds: input.durationSeconds,
        transcript: input.transcript,
        words: m.words,
        wpm: input.transcript.trim() ? m.wpm : 0,
        fillerCount: m.fillerCount,
        fillersPerMinute: input.transcript.trim() ? m.fillersPerMinute : 0,
        hedgeCount: m.hedgeCount,
        metrics: m as unknown as Prisma.InputJsonValue,
        rating: rating ? (rating as unknown as Prisma.InputJsonValue) : undefined,
        score,
        notes: input.notes ?? null,
      },
    });
    ok(res, created, 201);
  });

  r.delete('/english/attempts/:id', async (req, res) => {
    const a = await prisma.speakingAttempt.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!a) throw notFound('Attempt');
    await prisma.speakingAttempt.delete({ where: { id: a.id } });
    ok(res, { deleted: true });
  });

  /* ── phrases, words and corrections ── */
  r.get('/english/phrases', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    await ensureEnglishSeed(owner, zone);
    const { scope } = query(req, z.object({ scope: z.enum(['due', 'all']).default('all') }));
    const today = toDbDate(toLocalDate(new Date(), zone));
    const list = await prisma.englishPhrase.findMany({
      where: { ownerId: owner, archivedAt: null, ...(scope === 'due' ? { dueDate: { lte: today } } : {}) },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    });
    ok(res, list.map((p) => ({ ...p, dueDate: dateOnly(p.dueDate) })));
  });

  r.post('/english/phrases', async (req, res) => {
    const input = body(req, createPhraseSchema);
    const p = await prisma.englishPhrase.create({ data: { ownerId: ownerId(req), ...input, meaning: input.meaning ?? null, example: input.example ?? null, dueDate: toDbDate(addDays(toLocalDate(new Date(), tz(req)), 1)) } });
    ok(res, { ...p, dueDate: dateOnly(p.dueDate) }, 201);
  });

  r.patch('/english/phrases/:id', async (req, res) => {
    const p = await prisma.englishPhrase.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!p) throw notFound('Phrase');
    const { archived, ...input } = body(req, updatePhraseSchema);
    const updated = await prisma.englishPhrase.update({ where: { id: p.id }, data: { ...input, ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }) } });
    ok(res, { ...updated, dueDate: dateOnly(updated.dueDate) });
  });

  r.post('/english/phrases/:id/review', async (req, res) => {
    const p = await prisma.englishPhrase.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!p) throw notFound('Phrase');
    const { grade } = body(req, reviewPhraseSchema);
    const next = nextPhraseReview(p.intervalIndex, grade);
    const updated = await prisma.englishPhrase.update({
      where: { id: p.id },
      data: { intervalIndex: next.intervalIndex, dueDate: toDbDate(addDays(toLocalDate(new Date(), tz(req)), next.days)), reviewCount: { increment: 1 }, lastReviewedAt: new Date() },
    });
    ok(res, { ...updated, dueDate: dateOnly(updated.dueDate) });
  });

  /* ── optional AI feedback on an answer ── */
  const SYSTEM =
    'You are a kind, precise English speaking coach for job interviews in India. The learner spoke an answer that was transcribed automatically (punctuation and some words may be wrong). Reply in this exact Markdown structure: ' +
    '"### Corrections" — up to 6 bullets "❌ what they said → ✅ better" for grammar or word choice; ' +
    '"### Better answer" — a natural, confident version of their answer in under 150 words, keeping their facts (do not invent achievements); ' +
    '"### Delivery tips" — 3 short bullets; "### Score" — one line "Fluency x/10 · Grammar x/10 · Structure x/10". Use simple English.';
  r.post('/english/feedback', aiLimiter, async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, englishFeedbackSchema);
    const user = `Interview question: ${input.question || '(free speaking)'}\n\nTranscript of my spoken answer:\n"""${input.transcript}"""`;
    if (!input.confirmed) return ok(res, { preview: true, configured: aiConfigured(), system: SYSTEM, user, characters: SYSTEM.length + user.length });
    if (!aiConfigured()) throw new AppError(503, 'AI_DISABLED', 'AI feedback is optional and not configured. Add AI_PROVIDER, AI_API_KEY and AI_MODEL to .env to enable it.');
    if ((await usageToday(owner, tz(req))) >= env.AI_DAILY_REQUEST_LIMIT) throw new AppError(429, 'AI_DAILY_LIMIT', `Daily AI request limit (${env.AI_DAILY_REQUEST_LIMIT}) reached.`);
    let text = '';
    let okCall = false;
    try {
      text = await callProvider(SYSTEM, user);
      okCall = true;
    } finally {
      await prisma.aiUsage.create({ data: { ownerId: owner, feature: 'english-feedback', provider: env.AI_PROVIDER, model: env.AI_MODEL, inputChars: SYSTEM.length + user.length, outputChars: text.length, ok: okCall } });
    }
    ok(res, { preview: false, text });
  });

  return r;
}
