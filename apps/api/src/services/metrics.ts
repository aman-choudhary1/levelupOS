import {
  computeXp,
  eachDay,
  habitConsistency,
  levelFromXp,
  localRange,
  productivityScore,
  toDbDate,
  toLocalDate,
  dateOnly,
  type HabitLogStatus,
  type ScoreWeights,
  weekdayOf,
} from '@levelup/shared';
import { prisma } from '../db.js';
import { getSettings } from './common.js';

/**
 * Aggregations derived only from stored records. Session minutes are attributed
 * to the local date on which the session started (documented policy).
 */
export async function studyMinutesByDay(ownerId: string, from: string, to: string, tz: string) {
  const { start, end } = localRange(from, to, tz);
  const sessions = await prisma.studySession.findMany({
    where: { ownerId, status: 'FINISHED', startedAt: { gte: start, lt: end } },
    select: { startedAt: true, activeSeconds: true, category: true, topic: { select: { subject: { select: { roadmap: { select: { id: true, title: true, kind: true } } } } } } },
  });
  const byDay = new Map(eachDay(from, to).map((d) => [d, 0]));
  const byRoadmap = new Map<string, { id: string | null; title: string; kind: string | null; minutes: number }>();
  const byCategory = new Map<string, number>();
  let totalSeconds = 0;
  for (const s of sessions) {
    const day = toLocalDate(s.startedAt, tz);
    byDay.set(day, (byDay.get(day) ?? 0) + s.activeSeconds / 60);
    totalSeconds += s.activeSeconds;
    const rm = s.topic?.subject.roadmap;
    const key = rm?.id ?? `cat:${s.category}`;
    const row = byRoadmap.get(key) ?? { id: rm?.id ?? null, title: rm?.title ?? `Other · ${s.category.toLowerCase()}`, kind: rm?.kind ?? null, minutes: 0 };
    row.minutes += s.activeSeconds / 60;
    byRoadmap.set(key, row);
    byCategory.set(s.category, (byCategory.get(s.category) ?? 0) + s.activeSeconds / 60);
  }
  return {
    days: [...byDay.entries()].map(([date, minutes]) => ({ date, minutes: Math.round(minutes) })),
    byRoadmap: [...byRoadmap.values()].map((r) => ({ ...r, minutes: Math.round(r.minutes) })).sort((a, b) => b.minutes - a.minutes),
    byCategory: [...byCategory.entries()].map(([category, minutes]) => ({ category, minutes: Math.round(minutes) })),
    totalMinutes: Math.round(totalSeconds / 60),
    sessionCount: sessions.length,
  };
}

/** Counts of meaningful actions within a local-date range. */
export async function activityCounts(ownerId: string, from: string, to: string, tz: string) {
  const { start, end } = localRange(from, to, tz);
  const range = { gte: start, lt: end };
  const [topicsCompleted, revisionsDone, problemsSolved, dsaAttempts, tasksCompleted, habitCheckIns, applications, statusChanges, answered, attempts] =
    await Promise.all([
      prisma.topic.count({ where: { subject: { roadmap: { ownerId } }, completedAt: range } }),
      prisma.revision.count({ where: { ownerId, completedAt: range } }),
      prisma.dsaProblem.count({ where: { ownerId, solvedAt: range } }),
      prisma.dsaAttempt.count({ where: { problem: { ownerId }, attemptedAt: range } }),
      prisma.task.count({ where: { ownerId, status: 'DONE', completedAt: range } }),
      prisma.habitLog.count({ where: { habit: { ownerId }, status: 'DONE', date: { gte: toDbDate(from), lte: toDbDate(to) } } }),
      prisma.jobStatusEvent.count({ where: { job: { ownerId }, toStatus: 'APPLIED', changedAt: range } }),
      prisma.jobStatusEvent.count({ where: { job: { ownerId }, changedAt: range } }),
      prisma.testAnswer.count({ where: { attempt: { ownerId, status: 'SUBMITTED', submittedAt: range }, selectedOptionKey: { not: null } } }),
      prisma.testAttempt.findMany({
        where: { ownerId, status: 'SUBMITTED', submittedAt: range },
        select: { scoreQuarters: true, maxScore: true, submittedAt: true, test: { select: { type: true, title: true } } },
        orderBy: { submittedAt: 'asc' },
      }),
    ]);
  return { topicsCompleted, revisionsDone, problemsSolved, dsaAttempts, tasksCompleted, habitCheckIns, applications, statusChanges, questionsAnswered: answered, attempts };
}

/** Habit consistency across all active habits for a range. */
export async function habitSummary(ownerId: string, from: string, to: string) {
  const habits = await prisma.habit.findMany({
    where: { ownerId, active: true },
    include: { logs: { where: { date: { gte: toDbDate(from), lte: toDbDate(to) } } } },
  });
  let scheduled = 0;
  let done = 0;
  const perHabit = habits.map((h) => {
    const logs = Object.fromEntries(h.logs.map((l) => [dateOnly(l.date)!, l.status as HabitLogStatus]));
    const createdOn = dateOnly(h.createdAt)!;
    const effectiveFrom = createdOn > from ? createdOn : from;
    const c = effectiveFrom <= to ? habitConsistency(h.scheduledWeekdays, logs, effectiveFrom, to) : { scheduled: 0, done: 0, rate: 0 };
    scheduled += c.scheduled;
    done += c.done;
    return { id: h.id, title: h.title, ...c };
  });
  return { scheduled, done, rate: scheduled ? Math.round((done / scheduled) * 1000) / 10 : 0, perHabit };
}

/**
 * Productivity score per local date in [from, to], following docs/FEATURES.md weights.
 * Batched: a fixed number of queries regardless of range length.
 */
export async function scoreSeries(ownerId: string, from: string, to: string, tz: string, dailyMinutes: number, weights?: ScoreWeights) {
  const { preferences, scoreWeights } = await getSettings(ownerId);
  const { start, end } = localRange(from, to, tz);
  const range = { gte: start, lt: end };
  const [tasks, sessions, answers, dsaAttempts, habits, events] = await Promise.all([
    prisma.task.findMany({ where: { ownerId, dueDate: { gte: toDbDate(from), lte: toDbDate(to) }, status: { not: 'CANCELLED' } }, select: { dueDate: true, status: true } }),
    prisma.studySession.findMany({ where: { ownerId, status: 'FINISHED', startedAt: range }, select: { startedAt: true, activeSeconds: true } }),
    prisma.testAttempt.findMany({
      where: { ownerId, status: 'SUBMITTED', submittedAt: range },
      select: { submittedAt: true, _count: { select: { answers: { where: { selectedOptionKey: { not: null } } } } } },
    }),
    prisma.dsaAttempt.findMany({ where: { problem: { ownerId }, attemptedAt: range }, select: { attemptedAt: true } }),
    prisma.habit.findMany({
      where: { ownerId, active: true, createdAt: { lt: end } },
      select: { createdAt: true, scheduledWeekdays: true, logs: { where: { date: { gte: toDbDate(from), lte: toDbDate(to) } }, select: { date: true, status: true } } },
    }),
    prisma.jobStatusEvent.findMany({ where: { job: { ownerId }, changedAt: range }, select: { changedAt: true } }),
  ]);
  const inc = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
  const minutes = new Map<string, number>();
  sessions.forEach((s) => inc(minutes, toLocalDate(s.startedAt, tz), s.activeSeconds / 60));
  const practice = new Map<string, number>();
  answers.forEach((a) => inc(practice, toLocalDate(a.submittedAt!, tz), a._count.answers));
  dsaAttempts.forEach((a) => inc(practice, toLocalDate(a.attemptedAt, tz)));
  const career = new Map<string, number>();
  events.forEach((e) => inc(career, toLocalDate(e.changedAt, tz)));
  return eachDay(from, to).map((date) => {
    const dayTasks = tasks.filter((t) => dateOnly(t.dueDate) === date);
    const wd = weekdayOf(date);
    let habitTarget = 0;
    let habitDone = 0;
    for (const h of habits) {
      if (dateOnly(h.createdAt)! > date) continue;
      const log = h.logs.find((l) => dateOnly(l.date) === date);
      const scheduled = (h.scheduledWeekdays.length ? h.scheduledWeekdays : [0, 1, 2, 3, 4, 5, 6]).includes(wd);
      if (log?.status === 'REST' || !scheduled) continue;
      habitTarget++;
      if (log?.status === 'DONE') habitDone++;
    }
    const score = productivityScore(
      {
        task: { done: dayTasks.filter((t) => t.status === 'DONE').length, target: dayTasks.length },
        learning: { done: Math.round(minutes.get(date) ?? 0), target: dailyMinutes },
        practice: { done: practice.get(date) ?? 0, target: preferences.dailyPracticeTarget },
        habits: { done: habitDone, target: habitTarget },
        career: { done: career.get(date) ?? 0, target: preferences.careerDailyTarget },
      },
      weights ?? scoreWeights,
    );
    return { date, ...score };
  });
}

/** XP and level computed from all-time real activity. */
export async function xpSummary(ownerId: string) {
  const [minutes, topicsCompleted, revisionsDone, problemsSolved, questionsAnswered, tasksCompleted, habitCheckIns, applicationsSent] = await Promise.all([
    prisma.studySession.aggregate({ where: { ownerId, status: 'FINISHED' }, _sum: { activeSeconds: true } }),
    prisma.topic.count({ where: { subject: { roadmap: { ownerId } }, completedAt: { not: null } } }),
    prisma.revision.count({ where: { ownerId, completedAt: { not: null } } }),
    prisma.dsaProblem.count({ where: { ownerId, solvedAt: { not: null } } }),
    prisma.testAnswer.count({ where: { attempt: { ownerId, status: 'SUBMITTED' }, selectedOptionKey: { not: null } } }),
    prisma.task.count({ where: { ownerId, status: 'DONE' } }),
    prisma.habitLog.count({ where: { habit: { ownerId }, status: 'DONE' } }),
    prisma.jobStatusEvent.count({ where: { job: { ownerId }, toStatus: 'APPLIED' } }),
  ]);
  const inputs = {
    studyMinutes: Math.round((minutes._sum.activeSeconds ?? 0) / 60),
    topicsCompleted,
    revisionsDone,
    problemsSolved,
    questionsAnswered,
    tasksCompleted,
    habitCheckIns,
    applicationsSent,
  };
  const xp = computeXp(inputs);
  return { xp, ...levelFromXp(xp), inputs };
}

/** Consecutive days (ending today or yesterday) with any study minutes. */
export function studyStreak(days: { date: string; minutes: number }[], todayLocal: string): number {
  const set = new Set(days.filter((d) => d.minutes > 0).map((d) => d.date));
  let streak = 0;
  const cursor = new Date(`${todayLocal}T00:00:00Z`);
  if (!set.has(todayLocal)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (set.has(cursor.toISOString().slice(0, 10))) {
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}
