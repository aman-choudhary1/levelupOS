/**
 * CSPDCL plan engine: mastery from real answers, day session breakdowns, rescheduling,
 * cumulative/diagnostic test assembly and subject analytics.
 */
import type { MasteryState as DbMastery, Prisma, Question } from '@prisma/client';
import {
  DEFAULT_SCORING,
  addDays,
  classifyMastery,
  dateOnly,
  dayBreakdown,
  examBuffer,
  planReschedule,
  toDbDate,
  toLocalDate,
  topicAccuracy,
  tutorReportSchema,
  type SessionTopic,
} from '@levelup/shared';
import { prisma, type Tx } from '../db.js';
import { AppError, conflict, notFound } from '../lib/http.js';
import { getSettings } from './common.js';
import { EXAM_ROADMAP_KEY, type Snapshot } from './exam.js';
import { readCurriculum, seedOwner } from './seed.js';

const { units: curriculumUnits } = readCurriculum();
const dailyUnits = new Map<string, typeof curriculumUnits>();
for (const unit of curriculumUnits) {
  const key = `${unit.day}:${unit.topicId}`;
  const units = dailyUnits.get(key) ?? [];
  units.push(unit);
  dailyUnits.set(key, units);
}

export async function examRoadmap(ownerId: string) {
  const rm = await prisma.roadmap.findFirst({ where: { ownerId, seedKey: EXAM_ROADMAP_KEY } });
  if (!rm) throw notFound('Exam roadmap');
  if ((rm.meta as { planVersion?: number }).planVersion !== 3) {
    await seedOwner(ownerId);
    return prisma.roadmap.findUniqueOrThrow({ where: { id: rm.id } });
  }
  return rm;
}

/* ───────────────────────── Mastery ───────────────────────── */
/** Recompute mastery for every topic of the owner from submitted answers, study time and revisions. */
export async function recomputeMastery(ownerId: string, tz: string) {
  const today = toDbDate(toLocalDate(new Date(), tz));
  const [topics, attempts, minutes, overdue, { preferences }] = await Promise.all([
    prisma.topic.findMany({ where: { subject: { roadmap: { ownerId } }, archivedAt: null }, select: { id: true, status: true, mastery: true, masteryAccuracy: true, masteryAnswered: true } }),
    prisma.testAttempt.findMany({
      where: { ownerId, status: 'SUBMITTED' },
      orderBy: { submittedAt: 'asc' },
      select: { snapshot: true, testId: true, test: { select: { type: true } }, answers: { select: { questionKey: true, selectedOptionKey: true } } },
    }),
    prisma.studySession.groupBy({ by: ['topicId'], where: { ownerId, status: 'FINISHED', topicId: { not: null } }, _sum: { activeSeconds: true } }),
    prisma.revision.findMany({ where: { ownerId, completedAt: null, dueDate: { lt: today }, topicId: { not: null } }, select: { topicId: true } }),
    getSettings(ownerId),
  ]);
  const answersByTopic = new Map<string, boolean[]>();
  const successful = new Map<string, Set<string>>();
  for (const a of attempts) {
    const snap = a.snapshot as unknown as Snapshot;
    const sel = new Map(a.answers.map((x) => [x.questionKey, x.selectedOptionKey]));
    const practice = new Map<string, { count: number; correct: number }>();
    for (const q of snap.questions) {
      const chosen = sel.get(q.key);
      if (!q.topicId || !chosen) continue; // skipped questions are not evidence either way
      const list = answersByTopic.get(q.topicId) ?? [];
      list.push(chosen === q.correctKey);
      answersByTopic.set(q.topicId, list);
      const performance = practice.get(q.topicId) ?? { count: 0, correct: 0 };
      performance.count++;
      performance.correct += Number(chosen === q.correctKey);
      practice.set(q.topicId, performance);
    }
    if (a.test.type !== 'DIAGNOSTIC') for (const [topicId, result] of practice) {
      if (result.count < 3 || result.correct * 100 < result.count * preferences.examMasteryThreshold) continue;
      const distinct = successful.get(topicId) ?? new Set<string>();
      distinct.add(a.testId);
      successful.set(topicId, distinct);
    }
  }
  const minutesByTopic = new Map(minutes.map((m) => [m.topicId!, Math.round((m._sum.activeSeconds ?? 0) / 60)]));
  const overdueSet = new Set(overdue.map((o) => o.topicId!));
  const updates: Prisma.PrismaPromise<unknown>[] = [];
  for (const t of topics) {
    const answers = answersByTopic.get(t.id) ?? [];
    const { answered, accuracy } = topicAccuracy(answers);
    const mastery = classifyMastery({
      status: t.status, studyMinutes: minutesByTopic.get(t.id) ?? 0, answers, overdueRevision: overdueSet.has(t.id),
      masteryThreshold: preferences.examMasteryThreshold, successfulPracticeSessions: successful.get(t.id)?.size ?? 0,
    }) as DbMastery;
    if (mastery !== t.mastery || accuracy !== t.masteryAccuracy || answered !== t.masteryAnswered) {
      updates.push(prisma.topic.update({ where: { id: t.id }, data: { mastery, masteryAccuracy: accuracy, masteryAnswered: answered, masteryUpdatedAt: new Date() } }));
    }
  }
  for (let i = 0; i < updates.length; i += 50) await prisma.$transaction(updates.slice(i, i + 50));
  return { updated: updates.length };
}

/* ───────────────────────── Plan view ───────────────────────── */
const topicSelect = {
  id: true,
  seedKey: true,
  title: true,
  details: true,
  order: true,
  status: true,
  archivedAt: true,
  provenance: true,
  officiallyVerified: true,
  estimatedMinutes: true,
  difficulty: true,
  depth: true,
  mastery: true,
  masteryAccuracy: true,
  masteryAnswered: true,
  subject: { select: { id: true, title: true, section: true, order: true } },
  _count: { select: { questions: { where: { archivedAt: null } } } },
} satisfies Prisma.TopicSelect;

type PlanTopic = Prisma.TopicGetPayload<{ select: typeof topicSelect }>;
const asSession = (t: PlanTopic, day?: number, carried?: number | null): SessionTopic => ({
  id: t.id,
  title: t.title,
  details: dailyUnits.get(`${carried ?? day}:${t.seedKey}`)?.map((u) => u.title).join('; ') ?? t.details,
  estimatedMinutes: t.estimatedMinutes,
  difficulty: t.difficulty,
  accuracy: t.masteryAccuracy,
  answered: t.masteryAnswered,
  carriedFromDay: carried ?? null,
});

export async function examPlanView(ownerId: string, tz: string, dailyMinutes: number) {
  const rm = await examRoadmap(ownerId);
  await recomputeMastery(ownerId, tz);
  const todayLocal = toLocalDate(new Date(), tz);
  const [days, dueRevisions, diagnostic, tutorDiagnostics, weak, { preferences }] = await Promise.all([
    prisma.planDay.findMany({
      where: { roadmapId: rm.id },
      orderBy: { dayNumber: 'asc' },
      include: { topics: { include: { topic: { select: topicSelect } } } },
    }),
    prisma.revision.count({ where: { ownerId, completedAt: null, dueDate: { lte: toDbDate(todayLocal) }, OR: [{ topic: { archivedAt: null } }, { dsaProblem: { archivedAt: null } }] } }),
    prisma.testAttempt.count({ where: { ownerId, status: 'SUBMITTED', test: { type: 'DIAGNOSTIC' } } }),
    prisma.examTutorSession.findMany({ where: { ownerId, mode: 'diagnostic', importedAt: { not: null } }, select: { report: true } }),
    prisma.topic.findMany({ where: { subject: { roadmapId: rm.id }, archivedAt: null, mastery: 'REVISION_REQUIRED' }, select: topicSelect, take: 20 }),
    getSettings(ownerId),
  ]);
  const diagnosticDone = diagnostic > 0 || tutorDiagnostics.some(({ report }) => {
    const result = tutorReportSchema.safeParse(report);
    return result.success && result.data.questionsAttempted + result.data.skippedAnswers === 50;
  });
  const checkpointTests = await prisma.test.findMany({
    where: { ownerId, type: 'CUMULATIVE', archivedAt: null },
    select: { id: true, config: true, attempts: { orderBy: { startedAt: 'desc' }, take: 1, select: { id: true, status: true, scoreQuarters: true, maxScore: true } } },
  });
  const testByDay = new Map(checkpointTests.map((t) => [(t.config as { planDayId?: string }).planDayId, t]));
  const budget = dailyMinutes || 210;

  const view = days.map((d) => {
    const date = dateOnly(d.date)!;
    // Syllabus order (subject, then topic) keeps sessions deterministic and prerequisite-friendly.
    const byRole = (role: string) =>
      d.topics.filter((l) => l.role === role && !l.topic.archivedAt).sort((a, b) => a.topic.subject.order - b.topic.subject.order || a.topic.order - b.topic.order);
    const core = byRole('core');
    const general = byRole('general');
    const generalTitles = general.flatMap(({ topic }) => dailyUnits.get(`${d.dayNumber}:${topic.seedKey}`)?.map((u) => u.title) ?? [topic.title]);
    const backlog = byRole('backlog');
    const revision = byRole('revision');
    const dynamicWeak = d.phase === 'final' && d.kind === 'revision' && !revision.length && /weak/i.test(d.title) ? weak : [];
    const breakdown = dayBreakdown({
      kind: d.kind,
      phase: (d.phase as 'learning' | 'checkpoint' | 'final' | null) ?? null,
      budget,
      topics: core.map((l) => asSession(l.topic, d.dayNumber)),
      revisionTopics: d.phase === 'checkpoint' ? [...core, ...backlog].map((l) => asSession(l.topic, d.dayNumber, l.carriedFromDay)) : [...revision.map((l) => asSession(l.topic)), ...dynamicWeak.map((t) => asSession(t))],
      general: general.length ? { id: general[0].topic.id, title: generalTitles.join(' · ') } : null,
      dueRevisions: date === todayLocal ? dueRevisions : 0,
      diagnosticDone,
    });
    const test = testByDay.get(d.id);
    return {
      id: d.id,
      dayNumber: d.dayNumber,
      date,
      title: d.title,
      objective: d.objective,
      phase: d.phase,
      kind: d.kind,
      checkpoint: d.checkpoint,
      status: d.status,
      notes: d.notes,
      customized: d.customized,
      subjectLabel: d.subjectLabel,
      isToday: date === todayLocal && d.status !== 'SKIPPED',
      topics: core.map((l) => l.topic),
      backlog: backlog.map((l) => ({ ...l.topic, carriedFromDay: l.carriedFromDay })),
      general: general[0]?.topic ?? null,
      generalTitles,
      revisionTopicCount: revision.length + dynamicWeak.length,
      breakdown,
      checkpointTest: test ? { testId: test.id, attempt: test.attempts[0] ? { ...test.attempts[0], score: test.attempts[0].scoreQuarters === null ? null : test.attempts[0].scoreQuarters / 4 } : null } : null,
    };
  });

  const planEnd = view.map((d) => d.date).sort().at(-1) ?? null;
  const scheduled = new Set(view.flatMap((d) => [...d.topics, ...d.backlog].map((t) => t.id)));
  const allTopics = await prisma.topic.findMany({ where: { subject: { roadmapId: rm.id }, archivedAt: null }, select: { id: true, mastery: true, subject: { select: { section: true } } } });
  const masteryCounts = allTopics.reduce<Record<string, number>>((acc, t) => ((acc[t.mastery] = (acc[t.mastery] ?? 0) + 1), acc), {});
  return {
    roadmapId: rm.id,
    today: todayLocal,
    budget,
    examDate: preferences.examDate ?? null,
    planStart: view[0]?.date ?? null,
    planEnd,
    restDates: preferences.examRestDates,
    masteryThreshold: preferences.examMasteryThreshold,
    examBufferDays: examBuffer(planEnd, preferences.examDate ?? null),
    diagnosticDone,
    missedDays: view.filter((d) => d.status === 'PENDING' && d.date < todayLocal).length,
    structure: {
      learning: view.filter((d) => d.phase === 'learning').length,
      checkpoint: view.filter((d) => d.phase === 'checkpoint').length,
      final: view.filter((d) => d.phase === 'final').length,
    },
    coverage: {
      technicalTopics: allTopics.filter((t) => t.subject.section === 'TECHNICAL').length,
      technicalScheduled: allTopics.filter((t) => t.subject.section === 'TECHNICAL' && scheduled.has(t.id)).length,
      unscheduled: allTopics.filter((t) => t.subject.section === 'TECHNICAL' && !scheduled.has(t.id)).length,
    },
    mastery: masteryCounts,
    days: view,
  };
}

export function scheduleAroundRest(
  moves: { id: string; from: string; to: string }[],
  unavailable: string[],
) {
  const reserved = new Set(unavailable);
  let previous: string | undefined;
  return moves.map((move) => {
    let to = previous && move.to <= previous ? addDays(previous, 1) : move.to;
    while (reserved.has(to)) to = addDays(to, 1);
    previous = to;
    return { ...move, to };
  });
}

export async function recordPlanMove(tx: Tx, move: { id: string; from: string; to: string }, reason: string) {
  if (move.from === move.to) return;
  const before = await tx.planDay.findUniqueOrThrow({ where: { id: move.id }, select: { scheduleHistory: true } });
  const history = Array.isArray(before.scheduleHistory) ? before.scheduleHistory : [];
  const updated = await tx.planDay.updateMany({
    where: { id: move.id, status: 'PENDING', date: toDbDate(move.from) },
    data: { date: toDbDate(move.to), scheduleHistory: [...history, { from: move.from, to: move.to, reason, recordedAt: new Date().toISOString() }] },
  });
  if (!updated.count) throw conflict('The study day changed. Refresh the schedule and try again.');
}

/* ───────────────────────── Rescheduling ───────────────────────── */
export async function reschedule(ownerId: string, tz: string, strategy: 'absorb' | 'shift', apply: boolean) {
  const rm = await examRoadmap(ownerId);
  const today = toLocalDate(new Date(), tz);
  const days = await prisma.planDay.findMany({ where: { roadmapId: rm.id }, orderBy: { dayNumber: 'asc' } });
  const { preferences } = await getSettings(ownerId);
  const result = planReschedule(
    days.map((d) => ({ id: d.id, dayNumber: d.dayNumber, date: dateOnly(d.date)!, status: d.status, phase: d.phase })),
    today,
    strategy,
  );
  const moving = new Set(result.shifts.map((s) => s.id));
  result.shifts = scheduleAroundRest(result.shifts, [
    ...preferences.examRestDates, ...days.filter((d) => d.status === 'DONE' && !moving.has(d.id)).map((d) => dateOnly(d.date)!),
  ]).filter((s) => s.from !== s.to);
  if (result.shifts.length) {
    const dates = new Map(result.shifts.map((s) => [s.id, s.to]));
    result.newEndDate = days.map((d) => dates.get(d.id) ?? dateOnly(d.date)!).sort().at(-1) ?? null;
  }
  if (!apply || result.strategy === 'none') return { applied: false, ...result };
  await prisma.$transaction(async (tx) => {
    for (const a of result.absorbed) {
      const links = await tx.planDayTopic.findMany({ where: { planDayId: a.dayId, role: { in: ['core', 'general', 'backlog'] } } });
      if (links.length)
        await tx.planDayTopic.createMany({
          data: links.map((l) => ({ planDayId: a.intoDayId, topicId: l.topicId, role: 'backlog', carriedFromDay: l.carriedFromDay ?? a.dayNumber })),
          skipDuplicates: true,
        });
      // The missed day stays in history (SKIPPED) with a pointer to where its work went.
      const original = days.find((d) => d.id === a.dayId)!;
      const history = Array.isArray(original.scheduleHistory) ? original.scheduleHistory : [];
      const changed = await tx.planDay.updateMany({
        where: { id: a.dayId, status: 'PENDING', date: original.date },
        data: { status: 'SKIPPED', scheduleHistory: [...history, { reason: 'checkpoint backlog', intoDay: a.intoDayNumber, recordedAt: new Date().toISOString() }] },
      });
      if (!changed.count) throw conflict('The study day changed. Refresh the schedule and try again.');
    }
    for (const s of result.shifts) await recordPlanMove(tx, s, 'reschedule');
    if (result.newEndDate) await tx.roadmap.update({ where: { id: rm.id }, data: { targetDate: toDbDate(result.newEndDate) } });
  });
  return { applied: true, ...result };
}

/* ───────────────────────── Test assembly ───────────────────────── */
function shuffle<T>(a: T[]): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}

/** Round-robin pick across groups so every subject is represented; reviewed questions first. */
export function pickStratified<T extends Pick<Question, 'reviewStatus'>>(pool: T[], groupOf: (q: T) => string, count: number): T[] {
  const groups = new Map<string, T[]>();
  for (const q of shuffle(pool)) groups.set(groupOf(q), [...(groups.get(groupOf(q)) ?? []), q]);
  for (const [k, list] of groups) groups.set(k, [...list.filter((q) => q.reviewStatus === 'REVIEWED'), ...list.filter((q) => q.reviewStatus !== 'REVIEWED')]);
  const order = shuffle([...groups.keys()]);
  const out: T[] = [];
  while (out.length < count && order.some((k) => groups.get(k)!.length)) {
    for (const k of order) {
      const next = groups.get(k)!.shift();
      if (next) out.push(next);
      if (out.length >= count) break;
    }
  }
  return out;
}

/** 50-question diagnostic: 40 technical spread across all technical subjects + 10 general. Drafts allowed. */
export async function createDiagnostic(ownerId: string) {
  const base: Prisma.QuestionWhereInput = { ownerId, archivedAt: null, reviewStatus: { in: ['REVIEWED', 'DRAFT'] } };
  const [tech, gen] = await Promise.all([
    prisma.question.findMany({ where: { ...base, section: 'TECHNICAL' }, include: { topic: { select: { subjectId: true } } } }),
    prisma.question.findMany({ where: { ...base, section: 'GENERAL' }, include: { topic: { select: { subjectId: true } } } }),
  ]);
  const group = (q: (typeof tech)[number]) => q.subjectId ?? q.topic?.subjectId ?? 'other';
  const chosen = [...pickStratified(tech, group, 40), ...pickStratified(gen, group, 10)];
  if (chosen.length !== 50) throw new AppError(422, 'INSUFFICIENT_QUESTIONS', 'The diagnostic requires 40 technical and 10 general questions', undefined, { questions: { available: chosen.length, required: 50 } });
  return prisma.test.create({
    data: {
      ownerId,
      title: `Diagnostic — ${chosen.length} Q across all subjects`,
      type: 'DIAGNOSTIC',
      durationSeconds: 60 * 60,
      scoringRules: { ...DEFAULT_SCORING },
      config: { stratified: true },
      questions: { create: chosen.map((q, order) => ({ questionId: q.id, order })) },
    },
  });
}

/** Cumulative checkpoint test on everything scheduled before this checkpoint (+ its backlog). */
export async function createCumulativeTest(ownerId: string, planDayId: string) {
  const day = await prisma.planDay.findFirst({ where: { id: planDayId, roadmap: { ownerId, seedKey: EXAM_ROADMAP_KEY } } });
  if (!day || day.phase !== 'checkpoint') throw notFound('Checkpoint day');
  const existing = await prisma.test.findFirst({ where: { ownerId, type: 'CUMULATIVE', archivedAt: null, config: { path: ['planDayId'], equals: day.id } } });
  if (existing) return existing;
  const covered = await prisma.planDayTopic.findMany({
    where: { OR: [{ planDay: { roadmapId: day.roadmapId, dayNumber: { lt: day.dayNumber } }, role: 'core' }, { planDayId: day.id, role: 'backlog' }] },
    select: { topicId: true, topic: { select: { subjectId: true } } },
  });
  const topicIds = [...new Set(covered.map((c) => c.topicId))];
  const subjectIds = [...new Set(covered.map((c) => c.topic.subjectId))];
  const base: Prisma.QuestionWhereInput = { ownerId, archivedAt: null, reviewStatus: { in: ['REVIEWED', 'DRAFT'] } };
  const [tech, gen] = await Promise.all([
    prisma.question.findMany({ where: { ...base, section: 'TECHNICAL', OR: [{ topicId: { in: topicIds } }, { topicId: null, subjectId: { in: subjectIds } }] } }),
    prisma.question.findMany({ where: { ...base, section: 'GENERAL' } }),
  ]);
  const chosen = [...pickStratified(tech, (q) => q.topicId ?? q.subjectId ?? 'x', 40), ...pickStratified(gen, (q) => q.subjectId ?? 'g', 10)];
  if (chosen.length < 15) {
    throw new AppError(422, 'INSUFFICIENT_QUESTIONS', 'Not enough questions on the topics covered so far', undefined, { questions: { available: chosen.length, required: 15 } });
  }
  return prisma.test.create({
    data: {
      ownerId,
      title: `Checkpoint ${day.checkpoint ?? ''} — cumulative test (${chosen.length} Q)`,
      type: 'CUMULATIVE',
      durationSeconds: 60 * 60,
      scoringRules: { ...DEFAULT_SCORING },
      config: { planDayId: day.id, checkpoint: day.checkpoint, topicIds },
      questions: { create: chosen.map((q, order) => ({ questionId: q.id, order })) },
    },
  });
}

/* ───────────────────────── Subject analytics ───────────────────────── */
export async function subjectPerformance(ownerId: string, tz: string) {
  const rm = await examRoadmap(ownerId);
  await recomputeMastery(ownerId, tz);
  const [subjects, attempts] = await Promise.all([
    prisma.subject.findMany({
      where: { roadmapId: rm.id, archivedAt: null },
      orderBy: { order: 'asc' },
      select: { id: true, title: true, section: true, priority: true, topics: { where: { archivedAt: null }, select: { id: true, mastery: true } } },
    }),
    prisma.testAttempt.findMany({
      where: { ownerId, status: 'SUBMITTED' },
      orderBy: { submittedAt: 'asc' },
      select: { id: true, submittedAt: true, snapshot: true, test: { select: { type: true, title: true } }, answers: { select: { questionKey: true, selectedOptionKey: true } } },
    }),
  ]);
  const stat = new Map<string, { correct: number; wrong: number; skipped: number; trend: { attemptId: string; date: Date | null; type: string; accuracy: number | null }[] }>();
  for (const a of attempts) {
    const snap = a.snapshot as unknown as Snapshot;
    const sel = new Map(a.answers.map((x) => [x.questionKey, x.selectedOptionKey]));
    const per = new Map<string, { c: number; w: number }>();
    for (const q of snap.questions) {
      const sid = q.subjectId;
      if (!sid) continue;
      const s = stat.get(sid) ?? { correct: 0, wrong: 0, skipped: 0, trend: [] };
      const p = per.get(sid) ?? { c: 0, w: 0 };
      const chosen = sel.get(q.key);
      if (!chosen) s.skipped++;
      else if (chosen === q.correctKey) { s.correct++; p.c++; }
      else { s.wrong++; p.w++; }
      stat.set(sid, s);
      per.set(sid, p);
    }
    for (const [sid, p] of per) stat.get(sid)!.trend.push({ attemptId: a.id, date: a.submittedAt, type: a.test.type, accuracy: p.c + p.w ? Math.round((p.c / (p.c + p.w)) * 1000) / 10 : null });
  }
  return subjects.map((s) => {
    const x = stat.get(s.id) ?? { correct: 0, wrong: 0, skipped: 0, trend: [] };
    const answered = x.correct + x.wrong;
    const mastery = s.topics.reduce<Record<string, number>>((acc, t) => ((acc[t.mastery] = (acc[t.mastery] ?? 0) + 1), acc), {});
    return {
      subjectId: s.id,
      title: s.title,
      section: s.section,
      priority: s.priority,
      topics: s.topics.length,
      answered,
      skipped: x.skipped,
      accuracy: answered ? Math.round((x.correct / answered) * 1000) / 10 : null,
      /** Net marks per attempted question with exam marking (+1 / −0.25). */
      netPerQuestion: answered ? Math.round(((x.correct - 0.25 * x.wrong) / answered) * 100) / 100 : null,
      mastery,
      masteredPercent: s.topics.length ? Math.round(((mastery.MASTERED ?? 0) / s.topics.length) * 1000) / 10 : 0,
      trend: x.trend.slice(-6),
    };
  });
}

