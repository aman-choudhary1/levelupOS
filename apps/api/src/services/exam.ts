import type { Prisma } from '@prisma/client';
import { DEFAULT_SCORING, scoreAttempt, type ScoringRules } from '@levelup/shared';
import { prisma } from '../db.js';
import { AppError, notFound } from '../lib/http.js';

export const EXAM_ROADMAP_KEY = 'cspdcl-programmer';
export const FULL_MOCK = { technical: 80, general: 20, durationSeconds: 120 * 60 };
/** Seconds of grace for network latency after the deadline. */
export const DEADLINE_GRACE_MS = 5_000;
const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

export interface SnapshotQuestion {
  key: string;
  questionId: string;
  section: 'TECHNICAL' | 'GENERAL';
  stem: string;
  options: { key: string; text: string }[];
  correctKey: string;
  explanation: string | null;
  topicId: string | null;
  topicTitle: string | null;
  subjectId: string | null;
  subjectTitle: string | null;
  sourceLabel: string;
  reviewStatus: string;
}
export interface Snapshot {
  version: 1;
  scoring: ScoringRules;
  questions: SnapshotQuestion[];
}

export function buildSnapshot(
  questions: (Prisma.QuestionGetPayload<{
    include: { options: true; topic: { select: { title: true; subject: { select: { id: true; title: true } } } }; subject: { select: { title: true } } };
  }>)[],
  scoring: ScoringRules,
): Snapshot {
  return {
    version: 1,
    scoring,
    questions: questions.map((q, i) => {
      const options = [...q.options].sort((a, b) => a.order - b.order);
      const correctIdx = options.findIndex((o) => o.isCorrect);
      return {
        key: `q${i + 1}`,
        questionId: q.id,
        section: q.section,
        stem: q.stem,
        options: options.map((o, idx) => ({ key: OPTION_KEYS[idx], text: o.text })),
        correctKey: OPTION_KEYS[correctIdx],
        explanation: q.explanation,
        topicId: q.topicId,
        topicTitle: q.topic?.title ?? null,
        subjectId: q.subjectId ?? q.topic?.subject.id ?? null,
        subjectTitle: q.subject?.title ?? q.topic?.subject.title ?? null,
        sourceLabel: q.sourceLabel,
        reviewStatus: q.reviewStatus,
      };
    }),
  };
}

/** Public view of a snapshot — answer keys and explanations removed. */
export function safeSnapshot(s: Snapshot) {
  return s.questions.map((q) => ({
    key: q.key,
    section: q.section,
    stem: q.stem,
    options: q.options,
    topicTitle: q.topicTitle,
    subjectTitle: q.subjectTitle,
    sourceLabel: q.sourceLabel,
  }));
}

/**
 * Score and close an attempt. Idempotent and race-safe: row lock + status guard.
 * Wrong answers are copied to the mistake notebook (unique per attempt/question).
 */
export async function finalizeAttempt(attemptId: string, ownerId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "TestAttempt" WHERE id = ${attemptId}::uuid FOR UPDATE`;
    const attempt = await tx.testAttempt.findFirst({ where: { id: attemptId, ownerId }, include: { answers: true } });
    if (!attempt) throw notFound('Attempt');
    if (attempt.status === 'SUBMITTED') return attempt;
    const snapshot = attempt.snapshot as unknown as Snapshot;
    const keys = Object.fromEntries(snapshot.questions.map((q) => [q.key, q.correctKey]));
    const answers = Object.fromEntries(attempt.answers.map((a) => [a.questionKey, a.selectedOptionKey]));
    const result = scoreAttempt(keys, answers, snapshot.scoring ?? DEFAULT_SCORING);
    const updated = await tx.testAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'SUBMITTED',
        submittedAt: new Date(),
        scoreQuarters: result.scoreQuarters,
        correctCount: result.correct,
        wrongCount: result.wrong,
        skippedCount: result.skipped,
      },
      include: { answers: true },
    });
    const wrong = snapshot.questions.filter((q) => answers[q.key] && answers[q.key] !== q.correctKey);
    if (wrong.length) {
      await tx.mistake.createMany({
        skipDuplicates: true,
        data: wrong.map((q) => ({
          ownerId,
          source: 'EXAM',
          attemptId: attempt.id,
          questionKey: q.key,
          questionId: q.questionId,
          topicId: q.topicId,
          title: q.stem.slice(0, 500),
          yourAnswer: `${answers[q.key]}. ${q.options.find((o) => o.key === answers[q.key])?.text ?? ''}`,
          correctAnswer: `${q.correctKey}. ${q.options.find((o) => o.key === q.correctKey)?.text ?? ''}`,
          explanation: q.explanation,
        })),
      });
    }
    return updated;
  });
}

/** Auto-finalise an in-progress attempt whose deadline has passed. */
export async function finalizeIfExpired<T extends { id: string; status: string; deadlineAt: Date }>(attempt: T, ownerId: string) {
  if (attempt.status === 'IN_PROGRESS' && Date.now() > attempt.deadlineAt.getTime() + DEADLINE_GRACE_MS) {
    await finalizeAttempt(attempt.id, ownerId);
    return true;
  }
  return false;
}

export class InsufficientQuestionsError extends AppError {
  constructor(details: Record<string, { available: number; required: number }>) {
    super(422, 'INSUFFICIENT_QUESTIONS', 'Not enough eligible questions in your bank for this test', undefined, details);
  }
}

/** Per-topic accuracy across all submitted attempts. */
export async function topicPerformance(ownerId: string) {
  const attempts = await prisma.testAttempt.findMany({
    where: { ownerId, status: 'SUBMITTED' },
    select: { snapshot: true, answers: { select: { questionKey: true, selectedOptionKey: true } } },
  });
  const map = new Map<string, { key: string; topicId: string | null; title: string; subjectTitle: string | null; section: string; correct: number; wrong: number; skipped: number }>();
  for (const a of attempts) {
    const snap = a.snapshot as unknown as Snapshot;
    const ans = new Map(a.answers.map((x) => [x.questionKey, x.selectedOptionKey]));
    for (const q of snap.questions) {
      const key = q.topicId ?? `subject:${q.subjectId ?? q.section}`;
      const title = q.topicTitle ?? q.subjectTitle ?? (q.section === 'GENERAL' ? 'General section' : 'Technical (untagged)');
      const row = map.get(key) ?? { key, topicId: q.topicId, title, subjectTitle: q.subjectTitle, section: q.section, correct: 0, wrong: 0, skipped: 0 };
      const sel = ans.get(q.key);
      if (!sel) row.skipped++;
      else if (sel === q.correctKey) row.correct++;
      else row.wrong++;
      map.set(key, row);
    }
  }
  return [...map.values()]
    .map((r) => {
      const answered = r.correct + r.wrong;
      const accuracy = answered ? Math.round((r.correct / answered) * 1000) / 10 : null;
      return { ...r, answered, accuracy, weak: answered >= 3 && accuracy !== null && accuracy < 60 };
    })
    .sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101));
}
