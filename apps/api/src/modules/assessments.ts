import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, Question } from '@prisma/client';
import {
  DEFAULT_SCORING,
  ReviewStatus,
  Section,
  bulkReviewSchema,
  createChecklistItemSchema,
  createChecklistSchema,
  createMistakeSchema,
  createQuestionSchema,
  createTestSchema,
  diffDays,
  importQuestionsSchema,
  pagination,
  saveAnswerSchema,
  updateChecklistItemSchema,
  updateMistakeSchema,
  updateQuestionSchema,
  dateOnly,
} from '@levelup/shared';
import { prisma } from '../db.js';
import { AppError, badRequest, body, conflict, defined, notFound, ok, param, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { getSettings, today } from '../services/common.js';
import { createDiagnostic, recomputeMastery } from '../services/examplan.js';
import { summarise } from '../services/learning.js';
import {
  DEADLINE_GRACE_MS,
  EXAM_ROADMAP_KEY,
  FULL_MOCK,
  InsufficientQuestionsError,
  buildSnapshot,
  finalizeAttempt,
  finalizeIfExpired,
  safeSnapshot,
  topicPerformance,
  type Snapshot,
} from '../services/exam.js';

const questionInclude = {
  options: { orderBy: { order: 'asc' } },
  topic: { select: { id: true, title: true, subject: { select: { id: true, title: true } } } },
  subject: { select: { id: true, title: true } },
} satisfies Prisma.QuestionInclude;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function validateQuestionLinks(owner: string, topicId?: string | null, subjectId?: string | null) {
  if (topicId && !(await prisma.topic.count({ where: { id: topicId, subject: { roadmap: { ownerId: owner } } } }))) throw notFound('Topic');
  if (subjectId && !(await prisma.subject.count({ where: { id: subjectId, roadmap: { ownerId: owner } } }))) throw notFound('Subject');
}

const normalise = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

function attemptSummary(a: { scoreQuarters: number | null; maxScore: number; correctCount: number | null; wrongCount: number | null; skippedCount: number | null }) {
  return {
    score: a.scoreQuarters === null ? null : a.scoreQuarters / 4,
    maxScore: a.maxScore,
    correct: a.correctCount,
    wrong: a.wrongCount,
    skipped: a.skippedCount,
  };
}

export function assessmentRoutes() {
  const r = Router();

  /* ───────────── question bank ───────────── */
  r.get('/questions', async (req, res) => {
    const q = query(
      req,
      pagination.extend({
        section: Section.optional(),
        reviewStatus: ReviewStatus.optional(),
        subjectId: z.string().uuid().optional(),
        topicId: z.string().uuid().optional(),
        provenance: z.enum(['MANUAL', 'IMPORTED', 'STARTER', 'SAMPLE', 'AI_DRAFT']).optional(),
        q: z.string().max(200).optional(),
      }),
    );
    const where: Prisma.QuestionWhereInput = {
      ownerId: ownerId(req),
      archivedAt: null,
      ...(q.section ? { section: q.section } : {}),
      ...(q.reviewStatus ? { reviewStatus: q.reviewStatus } : {}),
      ...(q.subjectId ? { OR: [{ subjectId: q.subjectId }, { topic: { subjectId: q.subjectId } }] } : {}),
      ...(q.topicId ? { topicId: q.topicId } : {}),
      ...(q.provenance ? { provenance: q.provenance } : {}),
      ...(q.q ? { stem: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [total, data] = await Promise.all([
      prisma.question.count({ where }),
      prisma.question.findMany({
        where,
        include: questionInclude,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    res.json({ data, meta: { page: q.page, pageSize: q.pageSize, total } });
  });

  r.get('/questions/stats', async (req, res) => {
    const rows = await prisma.question.groupBy({
      by: ['section', 'reviewStatus'],
      where: { ownerId: ownerId(req), archivedAt: null },
      _count: { _all: true },
    });
    const get = (section: string, status: string) => rows.find((x) => x.section === section && x.reviewStatus === status)?._count._all ?? 0;
    const reviewedTechnical = get('TECHNICAL', 'REVIEWED');
    const reviewedGeneral = get('GENERAL', 'REVIEWED');
    ok(res, {
      technical: { draft: get('TECHNICAL', 'DRAFT'), reviewed: reviewedTechnical, rejected: get('TECHNICAL', 'REJECTED') },
      general: { draft: get('GENERAL', 'DRAFT'), reviewed: reviewedGeneral, rejected: get('GENERAL', 'REJECTED') },
      fullMockReady: reviewedTechnical >= FULL_MOCK.technical && reviewedGeneral >= FULL_MOCK.general,
      fullMockRequirement: { technical: FULL_MOCK.technical, general: FULL_MOCK.general },
    });
  });

  r.post('/questions', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createQuestionSchema);
    await validateQuestionLinks(owner, input.topicId, input.subjectId);
    const dup = await prisma.question.findFirst({ where: { ownerId: owner, archivedAt: null, stem: input.stem } });
    if (dup) throw conflict('A question with the same text already exists');
    const created = await prisma.question.create({
      data: {
        ownerId: owner,
        section: input.section,
        stem: input.stem,
        explanation: input.explanation ?? null,
        sourceLabel: input.sourceLabel,
        reviewStatus: input.reviewStatus,
        difficulty: input.difficulty ?? null,
        topicId: input.topicId ?? null,
        subjectId: input.subjectId ?? null,
        provenance: 'MANUAL',
        options: { create: input.options.map((o, order) => ({ text: o.text, isCorrect: o.isCorrect, order })) },
      },
      include: questionInclude,
    });
    ok(res, created, 201);
  });

  r.patch('/questions/:id', async (req, res) => {
    const owner = ownerId(req);
    const existing = await prisma.question.findFirst({ where: { id: param(req), ownerId: owner } });
    if (!existing) throw notFound('Question');
    const input = body(req, updateQuestionSchema);
    await validateQuestionLinks(owner, input.topicId, input.subjectId);
    // Editing never affects past attempts: each attempt stores an immutable snapshot.
    const updated = await prisma.$transaction(async (tx) => {
      if (input.options) {
        await tx.questionOption.deleteMany({ where: { questionId: existing.id } });
        await tx.questionOption.createMany({
          data: input.options.map((o, order) => ({ questionId: existing.id, text: o.text, isCorrect: o.isCorrect, order })),
        });
      }
      return tx.question.update({
        where: { id: existing.id },
        data: defined({
          section: input.section,
          stem: input.stem,
          explanation: input.explanation,
          sourceLabel: input.sourceLabel,
          reviewStatus: input.reviewStatus,
          difficulty: input.difficulty,
          topicId: input.topicId,
          subjectId: input.subjectId,
        }),
        include: questionInclude,
      });
    });
    ok(res, updated);
  });

  r.delete('/questions/:id', async (req, res) => {
    const existing = await prisma.question.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!existing) throw notFound('Question');
    ok(res, await prisma.question.update({ where: { id: existing.id }, data: { archivedAt: new Date() } }));
  });

  r.post('/questions/bulk-review', async (req, res) => {
    const { ids, reviewStatus } = body(req, bulkReviewSchema);
    const result = await prisma.question.updateMany({ where: { id: { in: ids }, ownerId: ownerId(req) }, data: { reviewStatus } });
    ok(res, { updated: result.count });
  });

  r.post('/questions/import', async (req, res) => {
    const owner = ownerId(req);
    const { preview, payload } = body(req, importQuestionsSchema);
    const exam = await prisma.roadmap.findFirst({
      where: { ownerId: owner, seedKey: EXAM_ROADMAP_KEY },
      include: { subjects: { select: { id: true, seedKey: true, topics: { select: { id: true, seedKey: true } } } } },
    });
    const subjectByKey = new Map(exam?.subjects.map((s) => [s.seedKey, s.id]) ?? []);
    const topicByKey = new Map(exam?.subjects.flatMap((s) => s.topics.map((t) => [t.seedKey, t.id])) ?? []);
    const existing = await prisma.question.findMany({ where: { ownerId: owner, archivedAt: null }, select: { stem: true, seedKey: true } });
    const stems = new Set(existing.map((e) => normalise(e.stem)));
    const keys = new Set(existing.map((e) => e.seedKey).filter(Boolean));
    const fresh: typeof payload.questions = [];
    const duplicates: string[] = [];
    for (const q of payload.questions) {
      const n = normalise(q.stem);
      if (stems.has(n) || (q.key && keys.has(q.key))) duplicates.push(q.stem.slice(0, 80));
      else {
        stems.add(n);
        if (q.key) keys.add(q.key);
        fresh.push(q);
      }
    }
    const summary = {
      total: payload.questions.length,
      toCreate: fresh.length,
      duplicates: duplicates.length,
      duplicateSamples: duplicates.slice(0, 10),
      bySection: {
        TECHNICAL: fresh.filter((q) => q.section === 'TECHNICAL').length,
        GENERAL: fresh.filter((q) => q.section === 'GENERAL').length,
      },
    };
    if (preview) return ok(res, { preview: true, ...summary });
    await prisma.$transaction(
      async (tx) => {
        for (const q of fresh) {
          await tx.question.create({
            data: {
              ownerId: owner,
              seedKey: q.key ?? null,
              section: q.section,
              stem: q.stem,
              explanation: q.explanation ?? null,
              sourceLabel: q.sourceLabel,
              reviewStatus: q.reviewStatus,
              difficulty: q.difficulty ?? null,
              provenance: 'IMPORTED',
              topicId: (q.topicKey && topicByKey.get(q.topicKey)) || null,
              subjectId: (q.subjectKey && subjectByKey.get(q.subjectKey)) || null,
              options: { create: q.options.map((text, order) => ({ text, order, isCorrect: order === q.correctIndex })) },
            },
          });
        }
      },
      { timeout: 60_000 },
    );
    ok(res, { preview: false, ...summary, created: fresh.length });
  });

  /* ───────────── tests ───────────── */
  r.get('/tests', async (req, res) => {
    const tests = await prisma.test.findMany({
      where: { ownerId: ownerId(req), archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        _count: { select: { questions: true } },
        attempts: { orderBy: { startedAt: 'desc' }, select: { id: true, status: true, startedAt: true, submittedAt: true, scoreQuarters: true, maxScore: true, deadlineAt: true } },
      },
    });
    ok(
      res,
      tests.map(({ attempts, ...t }) => ({
        ...t,
        attempts: attempts.map((a) => ({ ...a, score: a.scoreQuarters === null ? null : a.scoreQuarters / 4 })),
      })),
    );
  });

  r.post('/tests', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createTestSchema);
    const base: Prisma.QuestionWhereInput = { ownerId: owner, archivedAt: null };
    let chosen: Question[] = [];
    let durationSeconds = input.durationMinutes * 60;
    let titleText = input.title;

    // Diagnostic: 40 technical spread across every technical subject + 10 general (stratified).
    if (input.type === 'DIAGNOSTIC') return ok(res, await createDiagnostic(owner), 201);
    if (input.type === 'CUMULATIVE') throw badRequest('Cumulative tests are created from a checkpoint day in the 60-day plan');

    if (input.type === 'FULL_MOCK') {
      const [tech, gen] = await Promise.all([
        prisma.question.findMany({ where: { ...base, section: 'TECHNICAL', reviewStatus: 'REVIEWED' } }),
        prisma.question.findMany({ where: { ...base, section: 'GENERAL', reviewStatus: 'REVIEWED' } }),
      ]);
      if (tech.length < FULL_MOCK.technical || gen.length < FULL_MOCK.general) {
        throw new InsufficientQuestionsError({
          technical: { available: tech.length, required: FULL_MOCK.technical },
          general: { available: gen.length, required: FULL_MOCK.general },
        });
      }
      chosen = [...shuffle(tech).slice(0, FULL_MOCK.technical), ...shuffle(gen).slice(0, FULL_MOCK.general)];
      durationSeconds = FULL_MOCK.durationSeconds;
      titleText ??= `Full mock — ${today(tz(req))}`;
    } else {
      if (input.type === 'SUBJECT' && !input.subjectIds.length) throw badRequest('Choose at least one subject');
      if (input.type === 'TOPIC' && !input.topicIds.length) throw badRequest('Choose at least one topic');
      const scope: Prisma.QuestionWhereInput[] = [];
      if (input.subjectIds.length) scope.push({ subjectId: { in: input.subjectIds } }, { topic: { subjectId: { in: input.subjectIds } } });
      if (input.topicIds.length) scope.push({ topicId: { in: input.topicIds } });
      const pool = await prisma.question.findMany({
        where: {
          ...base,
          ...(scope.length ? { OR: scope } : {}),
          ...(input.section ? { section: input.section } : {}),
          reviewStatus: input.includeDrafts ? { in: ['REVIEWED', 'DRAFT'] } : 'REVIEWED',
        },
      });
      if (pool.length < input.count) {
        throw new InsufficientQuestionsError({ questions: { available: pool.length, required: input.count } });
      }
      let ordered = shuffle(pool);
      if (input.prioritiseWeak) {
        const mistakes = await prisma.mistake.findMany({ where: { ownerId: owner, resolvedAt: null, questionId: { not: null } }, select: { questionId: true } });
        const weak = new Set(mistakes.map((m) => m.questionId));
        ordered = [...ordered.filter((q) => weak.has(q.id)), ...ordered.filter((q) => !weak.has(q.id))];
      }
      chosen = ordered.slice(0, input.count);
      titleText ??= `${input.type === 'TOPIC' ? 'Topic quiz' : input.type === 'SUBJECT' ? 'Subject test' : 'Practice set'} — ${chosen.length} Q`;
    }

    const test = await prisma.test.create({
      data: {
        ownerId: owner,
        title: titleText,
        type: input.type,
        durationSeconds,
        scoringRules: { ...DEFAULT_SCORING },
        config: { subjectIds: input.subjectIds, topicIds: input.topicIds, section: input.section ?? null, includeDrafts: input.includeDrafts },
        questions: { create: chosen.map((q, order) => ({ questionId: q.id, order })) },
      },
      include: { _count: { select: { questions: true } } },
    });
    ok(res, test, 201);
  });

  r.delete('/tests/:id', async (req, res) => {
    const t = await prisma.test.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!t) throw notFound('Test');
    ok(res, await prisma.test.update({ where: { id: t.id }, data: { archivedAt: new Date() } }));
  });

  /** Start (or resume) an attempt. Snapshot is frozen at creation. */
  r.post('/tests/:id/attempts', async (req, res) => {
    const owner = ownerId(req);
    const test = await prisma.test.findFirst({
      where: { id: param(req), ownerId: owner, archivedAt: null },
      include: { questions: { orderBy: { order: 'asc' }, include: { question: { include: questionInclude } } } },
    });
    if (!test) throw notFound('Test');
    const open = await prisma.testAttempt.findFirst({ where: { testId: test.id, ownerId: owner, status: 'IN_PROGRESS' } });
    if (open && !(await finalizeIfExpired(open, owner))) return ok(res, { id: open.id, resumed: true });
    const questions = test.questions.map((tq) => tq.question).filter((q) => q.options.some((o) => o.isCorrect));
    if (!questions.length) throw new AppError(422, 'INSUFFICIENT_QUESTIONS', 'This test has no usable questions left');
    const scoring = (test.scoringRules as unknown as typeof DEFAULT_SCORING) ?? DEFAULT_SCORING;
    const snapshot = buildSnapshot(questions, scoring);
    const startedAt = new Date();
    const attempt = await prisma.testAttempt.create({
      data: {
        testId: test.id,
        ownerId: owner,
        startedAt,
        deadlineAt: new Date(startedAt.getTime() + test.durationSeconds * 1000),
        maxScore: questions.length * scoring.correct,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
      },
    });
    ok(res, { id: attempt.id, resumed: false }, 201);
  });

  r.get('/attempts', async (req, res) => {
    const attempts = await prisma.testAttempt.findMany({
      where: { ownerId: ownerId(req) },
      orderBy: { startedAt: 'desc' },
      take: 200,
      select: {
        id: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        deadlineAt: true,
        scoreQuarters: true,
        maxScore: true,
        correctCount: true,
        wrongCount: true,
        skippedCount: true,
        test: { select: { id: true, title: true, type: true } },
      },
    });
    ok(res, attempts.map((a) => ({ ...a, ...attemptSummary(a) })));
  });

  r.get('/attempts/:id', async (req, res) => {
    const owner = ownerId(req);
    let attempt = await prisma.testAttempt.findFirst({ where: { id: param(req), ownerId: owner }, include: { answers: true, test: true } });
    if (!attempt) throw notFound('Attempt');
    if (await finalizeIfExpired(attempt, owner)) {
      attempt = await prisma.testAttempt.findFirstOrThrow({ where: { id: attempt.id }, include: { answers: true, test: true } });
    }
    const snapshot = attempt.snapshot as unknown as Snapshot;
    ok(res, {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      deadlineAt: attempt.deadlineAt,
      submittedAt: attempt.submittedAt,
      serverNow: new Date(),
      test: { id: attempt.test.id, title: attempt.test.title, type: attempt.test.type, durationSeconds: attempt.test.durationSeconds },
      scoring: snapshot.scoring,
      questions: safeSnapshot(snapshot),
      answers: Object.fromEntries(attempt.answers.map((a) => [a.questionKey, { selectedOptionKey: a.selectedOptionKey, flagged: a.flagged }])),
      ...(attempt.status === 'SUBMITTED' ? attemptSummary(attempt) : {}),
    });
  });

  r.put('/attempts/:id/answers/:key', async (req, res) => {
    const owner = ownerId(req);
    const id = param(req);
    const key = String(req.params.key ?? '');
    const input = body(req, saveAnswerSchema);
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "TestAttempt" WHERE id = ${id}::uuid FOR UPDATE`;
      const attempt = await tx.testAttempt.findFirst({ where: { id, ownerId: owner } });
      if (!attempt) throw notFound('Attempt');
      if (attempt.status !== 'IN_PROGRESS') throw new AppError(409, 'ATTEMPT_CLOSED', 'This attempt has already been submitted');
      if (Date.now() > attempt.deadlineAt.getTime() + DEADLINE_GRACE_MS) return { expired: true as const };
      const q = (attempt.snapshot as unknown as Snapshot).questions.find((x) => x.key === key);
      if (!q) throw notFound('Question');
      if (input.selectedOptionKey !== null && !q.options.some((o) => o.key === input.selectedOptionKey)) {
        throw badRequest('Unknown option');
      }
      const saved = await tx.testAnswer.upsert({
        where: { attemptId_questionKey: { attemptId: id, questionKey: key } },
        create: { attemptId: id, questionKey: key, selectedOptionKey: input.selectedOptionKey, flagged: input.flagged ?? false },
        update: { selectedOptionKey: input.selectedOptionKey, ...(input.flagged !== undefined ? { flagged: input.flagged } : {}) },
      });
      return { expired: false as const, saved };
    });
    if (result.expired) {
      await finalizeAttempt(id, owner);
      throw new AppError(409, 'DEADLINE_PASSED', 'Time is up — your attempt was submitted automatically');
    }
    ok(res, { questionKey: key, selectedOptionKey: result.saved.selectedOptionKey, flagged: result.saved.flagged });
  });

  r.post('/attempts/:id/submit', async (req, res) => {
    const a = await finalizeAttempt(param(req), ownerId(req));
    // Topic mastery is derived from answers, so refresh it right after scoring.
    await recomputeMastery(ownerId(req), tz(req));
    ok(res, { id: a.id, status: a.status, ...attemptSummary(a) });
  });

  r.get('/attempts/:id/results', async (req, res) => {
    const owner = ownerId(req);
    const id = param(req);
    let attempt = await prisma.testAttempt.findFirst({ where: { id, ownerId: owner }, include: { answers: true, test: true } });
    if (!attempt) throw notFound('Attempt');
    if (attempt.status !== 'SUBMITTED') {
      if (!(await finalizeIfExpired(attempt, owner))) throw new AppError(409, 'NOT_SUBMITTED', 'Results are available after submission');
      attempt = await prisma.testAttempt.findFirstOrThrow({ where: { id, ownerId: owner }, include: { answers: true, test: true } });
    }
    const snapshot = attempt.snapshot as unknown as Snapshot;
    const answers = new Map(attempt.answers.map((a) => [a.questionKey, a]));
    const questions = snapshot.questions.map((q) => {
      const sel = answers.get(q.key)?.selectedOptionKey ?? null;
      return { ...q, selectedOptionKey: sel, flagged: answers.get(q.key)?.flagged ?? false, outcome: !sel ? 'SKIPPED' : sel === q.correctKey ? 'CORRECT' : 'WRONG' };
    });
    const group = (keyFn: (q: (typeof questions)[number]) => string) => {
      const m = new Map<string, { name: string; correct: number; wrong: number; skipped: number; total: number }>();
      for (const q of questions) {
        const k = keyFn(q);
        const row = m.get(k) ?? { name: k, correct: 0, wrong: 0, skipped: 0, total: 0 };
        row.total++;
        if (q.outcome === 'CORRECT') row.correct++;
        else if (q.outcome === 'WRONG') row.wrong++;
        else row.skipped++;
        m.set(k, row);
      }
      return [...m.values()].map((x) => ({
        ...x,
        net: x.correct * snapshot.scoring.correct + x.wrong * snapshot.scoring.wrong,
        accuracy: x.correct + x.wrong ? Math.round((x.correct / (x.correct + x.wrong)) * 1000) / 10 : null,
      }));
    };
    const durationSeconds = attempt.submittedAt ? Math.round((attempt.submittedAt.getTime() - attempt.startedAt.getTime()) / 1000) : null;
    ok(res, {
      id: attempt.id,
      test: { id: attempt.test.id, title: attempt.test.title, type: attempt.test.type },
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      durationSeconds,
      scoring: snapshot.scoring,
      ...attemptSummary(attempt),
      bySection: group((q) => q.section),
      bySubject: group((q) => q.subjectTitle ?? 'Untagged'),
      byTopic: group((q) => q.topicTitle ?? q.subjectTitle ?? 'Untagged').sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101)),
      questions,
    });
  });

  /* ───────────── mistakes ───────────── */
  r.get('/mistakes', async (req, res) => {
    const q = query(req, z.object({ status: z.enum(['open', 'resolved', 'all']).default('open'), source: z.string().max(20).optional() }));
    ok(
      res,
      await prisma.mistake.findMany({
        where: {
          ownerId: ownerId(req),
          ...(q.status === 'open' ? { resolvedAt: null } : q.status === 'resolved' ? { resolvedAt: { not: null } } : {}),
          ...(q.source ? { source: q.source } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
        include: { topic: { select: { id: true, title: true } }, dsaProblem: { select: { id: true, title: true } } },
      }),
    );
  });

  r.post('/mistakes', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createMistakeSchema);
    await validateQuestionLinks(owner, input.topicId, null);
    if (input.dsaProblemId && !(await prisma.dsaProblem.count({ where: { id: input.dsaProblemId, ownerId: owner } }))) throw notFound('Problem');
    ok(
      res,
      await prisma.mistake.create({
        data: {
          ownerId: owner,
          source: input.dsaProblemId ? 'DSA' : 'MANUAL',
          title: input.title,
          note: input.note ?? null,
          topicId: input.topicId ?? null,
          dsaProblemId: input.dsaProblemId ?? null,
          correctAnswer: input.correctAnswer ?? null,
        },
      }),
      201,
    );
  });

  r.patch('/mistakes/:id', async (req, res) => {
    const m = await prisma.mistake.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!m) throw notFound('Mistake');
    const input = body(req, updateMistakeSchema);
    ok(
      res,
      await prisma.mistake.update({
        where: { id: m.id },
        data: defined({ note: input.note, resolvedAt: input.resolved === undefined ? undefined : input.resolved ? new Date() : null }),
      }),
    );
  });

  r.delete('/mistakes/:id', async (req, res) => {
    const m = await prisma.mistake.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!m) throw notFound('Mistake');
    await prisma.mistake.delete({ where: { id: m.id } });
    ok(res, { deleted: true });
  });

  r.get('/exam/weak-topics', async (req, res) => {
    ok(res, await topicPerformance(ownerId(req)));
  });

  /* ───────────── checklists (interview prep, documents, verification) ───────────── */
  r.get('/checklists', async (req, res) => {
    const q = query(req, z.object({ scope: z.string().max(60).optional() }));
    ok(
      res,
      await prisma.checklist.findMany({
        where: { ownerId: ownerId(req), ...(q.scope ? { scope: q.scope } : {}) },
        orderBy: { createdAt: 'asc' },
        include: { items: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] } },
      }),
    );
  });

  r.post('/checklists', async (req, res) => {
    const input = body(req, createChecklistSchema);
    ok(res, await prisma.checklist.create({ data: { ownerId: ownerId(req), scope: input.scope, title: input.title }, include: { items: true } }), 201);
  });

  r.delete('/checklists/:id', async (req, res) => {
    const c = await prisma.checklist.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!c) throw notFound('Checklist');
    await prisma.checklist.delete({ where: { id: c.id } });
    ok(res, { deleted: true });
  });

  r.post('/checklists/:id/items', async (req, res) => {
    const c = await prisma.checklist.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!c) throw notFound('Checklist');
    const input = body(req, createChecklistItemSchema);
    const max = await prisma.checklistItem.aggregate({ where: { checklistId: c.id }, _max: { order: true } });
    ok(
      res,
      await prisma.checklistItem.create({
        data: { checklistId: c.id, title: input.title, details: input.details ?? null, order: input.order ?? (max._max.order ?? -1) + 1 },
      }),
      201,
    );
  });

  r.patch('/checklist-items/:id', async (req, res) => {
    const item = await prisma.checklistItem.findFirst({ where: { id: param(req), checklist: { ownerId: ownerId(req) } } });
    if (!item) throw notFound('Checklist item');
    const input = body(req, updateChecklistItemSchema);
    ok(
      res,
      await prisma.checklistItem.update({
        where: { id: item.id },
        data: defined({
          title: input.title,
          details: input.details,
          order: input.order,
          done: input.done,
          doneAt: input.done === undefined ? undefined : input.done ? new Date() : null,
        }),
      }),
    );
  });

  r.delete('/checklist-items/:id', async (req, res) => {
    const item = await prisma.checklistItem.findFirst({ where: { id: param(req), checklist: { ownerId: ownerId(req) } } });
    if (!item) throw notFound('Checklist item');
    await prisma.checklistItem.delete({ where: { id: item.id } });
    ok(res, { deleted: true });
  });

  /* ───────────── exam overview ───────────── */
  r.get('/exam/overview', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const todayLocal = today(zone);
    const roadmap = await prisma.roadmap.findFirst({
      where: { ownerId: owner, seedKey: EXAM_ROADMAP_KEY },
      include: {
        subjects: {
          where: { archivedAt: null },
          orderBy: { order: 'asc' },
          select: { id: true, title: true, section: true, priority: true, topics: { where: { archivedAt: null }, select: { status: true, provenance: true } } },
        },
        planDays: { orderBy: { dayNumber: 'asc' }, select: { id: true, dayNumber: true, date: true, status: true, title: true, kind: true, subjectLabel: true, practiceTarget: true } },
      },
    });
    if (!roadmap) return ok(res, null);
    const { preferences } = await getSettings(owner);
    const examDate = preferences.examDate ?? null;
    const planEnd = roadmap.targetDate ? dateOnly(roadmap.targetDate) : null;
    const days = roadmap.planDays.map((d) => ({ ...d, date: dateOnly(d.date)! }));
    const due = days.filter((d) => d.date <= todayLocal);
    const done = days.filter((d) => d.status === 'DONE');
    const todayPlan = days.find((d) => d.date === todayLocal) ?? null;
    const attempts = await prisma.testAttempt.findMany({
      where: { ownerId: owner, status: 'SUBMITTED', test: { type: 'FULL_MOCK' } },
      orderBy: { submittedAt: 'asc' },
      select: { id: true, submittedAt: true, scoreQuarters: true, maxScore: true },
    });
    const scores = attempts.map((a) => (a.scoreQuarters ?? 0) / 4);
    const section = (s: 'TECHNICAL' | 'GENERAL') =>
      summarise(roadmap.subjects.filter((x) => x.section === s).flatMap((x) => x.topics.map((t) => t.status)));
    ok(res, {
      roadmap: { id: roadmap.id, title: roadmap.title, startDate: roadmap.startDate, targetDate: roadmap.targetDate, meta: roadmap.meta },
      progress: summarise(roadmap.subjects.flatMap((s) => s.topics.map((t) => t.status))),
      sections: { technical: section('TECHNICAL'), general: section('GENERAL') },
      subjects: roadmap.subjects.map((s) => ({
        id: s.id,
        title: s.title,
        section: s.section,
        priority: s.priority,
        progress: summarise(s.topics.map((t) => t.status)),
        recommendedTopics: s.topics.filter((t) => t.provenance?.startsWith('recommended')).length,
      })),
      plan: {
        totalDays: days.length,
        doneDays: done.length,
        dueDays: due.length,
        behindBy: due.filter((d) => d.status === 'PENDING').length,
        today: todayPlan,
        planEnd,
      },
      countdown: {
        examDate,
        daysToExam: examDate ? diffDays(todayLocal, examDate) : null,
        daysToPlanEnd: planEnd ? diffDays(todayLocal, planEnd) : null,
      },
      mocks: {
        count: scores.length,
        best: scores.length ? Math.max(...scores) : null,
        average: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : null,
        last: scores.length ? scores[scores.length - 1] : null,
        history: attempts.map((a) => ({ id: a.id, date: a.submittedAt, score: (a.scoreQuarters ?? 0) / 4, maxScore: a.maxScore })),
      },
    });
  });

  return r;
}
