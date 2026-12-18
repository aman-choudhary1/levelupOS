import { Router } from 'express';
import { diffDays, eachDay, localRange, rangeQuerySchema, toLocalDate, WEEKDAY_SHORT, weekdayOf } from '@levelup/shared';
import { prisma } from '../db.js';
import { badRequest, ok, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { roadmapsWithProgress } from '../services/learning.js';
import { activityCounts, habitSummary, scoreSeries, studyMinutesByDay } from '../services/metrics.js';
import { topicPerformance } from '../services/exam.js';

export function analyticsRoutes() {
  const r = Router();

  r.get('/analytics', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const { from, to } = query(req, rangeQuerySchema);
    if (diffDays(from, to) > 730) throw badRequest('Range is limited to two years');
    const { start, end } = localRange(from, to, zone);
    const range = { gte: start, lt: end };

    const [minutes, counts, habits, roadmaps, topicsDone, solved, attempts, jobs, events, goals, perf, scores] = await Promise.all([
      studyMinutesByDay(owner, from, to, zone),
      activityCounts(owner, from, to, zone),
      habitSummary(owner, from, to),
      roadmapsWithProgress(owner),
      prisma.topic.findMany({ where: { subject: { roadmap: { ownerId: owner } }, completedAt: range }, select: { completedAt: true } }),
      prisma.dsaProblem.findMany({ where: { ownerId: owner, solvedAt: range }, select: { solvedAt: true, difficulty: true } }),
      prisma.testAttempt.findMany({
        where: { ownerId: owner, status: 'SUBMITTED', submittedAt: range },
        orderBy: { submittedAt: 'asc' },
        select: { id: true, submittedAt: true, scoreQuarters: true, maxScore: true, correctCount: true, wrongCount: true, skippedCount: true, test: { select: { title: true, type: true } } },
      }),
      prisma.jobApplication.findMany({ where: { ownerId: owner, archivedAt: null }, select: { status: true, appliedDate: true, events: { select: { toStatus: true } } } }),
      prisma.jobStatusEvent.findMany({ where: { job: { ownerId: owner }, toStatus: 'APPLIED', changedAt: range }, select: { changedAt: true } }),
      prisma.goal.groupBy({ by: ['status'], where: { ownerId: owner }, _count: { _all: true } }),
      topicPerformance(owner),
      diffDays(from, to) <= 120 ? scoreSeries(owner, from, to, zone, req.auth!.dailyMinutes) : Promise.resolve(null),
    ]);

    const perDay = (dates: (Date | null)[]) => {
      const m = new Map(eachDay(from, to).map((d) => [d, 0]));
      for (const d of dates) if (d) m.set(toLocalDate(d, zone), (m.get(toLocalDate(d, zone)) ?? 0) + 1);
      return [...m.entries()].map(([date, count]) => ({ date, count }));
    };

    // Funnel from status history (an application counts in every stage it reached).
    const reached = (stage: string) => jobs.filter((j) => j.status === stage || j.events.some((e) => e.toStatus === stage)).length;
    const applied = jobs.filter((j) => j.status !== 'SAVED' || j.events.some((e) => e.toStatus !== 'SAVED')).length;

    // Weekday distribution and best focus day
    const weekday = WEEKDAY_SHORT.map((name, i) => ({ name, minutes: minutes.days.filter((d) => weekdayOf(d.date) === i).reduce((s, d) => s + d.minutes, 0) }));
    const activeDays = minutes.days.filter((d) => d.minutes > 0).length;
    const totalDays = minutes.days.length;
    const mockScores = attempts.filter((a) => a.test.type === 'FULL_MOCK').map((a) => (a.scoreQuarters ?? 0) / 4);
    const validScores = scores?.filter((s) => s.score !== null) ?? [];

    /* ── personalised, rule-based insights (only from data that exists) ── */
    const insights: { tone: 'positive' | 'neutral' | 'warning'; text: string }[] = [];
    if (minutes.totalMinutes > 0) {
      const best = [...weekday].sort((a, b) => b.minutes - a.minutes)[0];
      insights.push({ tone: 'neutral', text: `You studied ${Math.round(minutes.totalMinutes / 6) / 10} h over ${activeDays} of ${totalDays} days; ${best.name} is your strongest day.` });
      const avg = minutes.totalMinutes / Math.max(1, totalDays);
      if (req.auth!.dailyMinutes && avg < req.auth!.dailyMinutes * 0.6)
        insights.push({ tone: 'warning', text: `Average ${Math.round(avg)} min/day is below 60% of your ${req.auth!.dailyMinutes}-minute target. Consider a smaller, consistent target.` });
      if (minutes.byRoadmap[0]) insights.push({ tone: 'neutral', text: `${Math.round((minutes.byRoadmap[0].minutes / minutes.totalMinutes) * 100)}% of focus time went to ${minutes.byRoadmap[0].title}.` });
    }
    const weak = perf.filter((p) => p.weak).slice(0, 3);
    if (weak.length) insights.push({ tone: 'warning', text: `Weakest areas from tests: ${weak.map((w) => `${w.title} (${w.accuracy}%)`).join(', ')}. Schedule a targeted quiz.` });
    if (mockScores.length >= 2) {
      const delta = mockScores[mockScores.length - 1] - mockScores[0];
      insights.push({ tone: delta >= 0 ? 'positive' : 'warning', text: `Full-mock score moved ${delta >= 0 ? '+' : ''}${delta} from ${mockScores[0]} to ${mockScores[mockScores.length - 1]} in this period.` });
    }
    if (habits.scheduled > 0) insights.push({ tone: habits.rate >= 70 ? 'positive' : 'warning', text: `Habit consistency is ${habits.rate}% (${habits.done}/${habits.scheduled} scheduled check-ins).` });
    if (applied > 0) insights.push({ tone: 'neutral', text: `${applied} applications so far; ${reached('INTERVIEW')} reached interviews (${Math.round((reached('INTERVIEW') / applied) * 100)}%).` });
    if (counts.problemsSolved) insights.push({ tone: 'positive', text: `${counts.problemsSolved} DSA problems solved in this period.` });

    ok(res, {
      range: { from, to, days: totalDays },
      study: { ...minutes, activeDays, weekday, averagePerDay: Math.round(minutes.totalMinutes / Math.max(1, totalDays)) },
      counts: { ...counts, attempts: undefined },
      completions: { topics: perDay(topicsDone.map((x) => x.completedAt)), problems: perDay(solved.map((x) => x.solvedAt)) },
      dsa: {
        solvedByDifficulty: ['EASY', 'MEDIUM', 'HARD'].map((d) => ({ difficulty: d, count: solved.filter((s) => s.difficulty === d).length })),
      },
      exam: {
        attempts: attempts.map((a) => ({
          id: a.id,
          date: a.submittedAt,
          title: a.test.title,
          type: a.test.type,
          score: (a.scoreQuarters ?? 0) / 4,
          maxScore: a.maxScore,
          percent: a.maxScore ? Math.round(((a.scoreQuarters ?? 0) / 4 / a.maxScore) * 1000) / 10 : 0,
          correct: a.correctCount,
          wrong: a.wrongCount,
          skipped: a.skippedCount,
        })),
        topicPerformance: perf.slice(0, 25),
      },
      roadmaps: roadmaps.map((rm) => ({ id: rm.id, title: rm.title, kind: rm.kind, progress: rm.progress })),
      jobs: {
        funnel: [
          { stage: 'Applied', count: applied },
          { stage: 'Screening', count: reached('SCREENING') },
          { stage: 'Interview', count: reached('INTERVIEW') },
          { stage: 'Offer', count: reached('OFFER') },
        ],
        rejected: reached('REJECTED'),
        appliedInRange: perDay(events.map((e) => e.changedAt)),
      },
      habits,
      goals: Object.fromEntries(goals.map((g) => [g.status, g._count._all])),
      productivity: scores
        ? {
            series: scores.map((s) => ({ date: s.date, score: s.score })),
            average: validScores.length ? Math.round(validScores.reduce((a, s) => a + (s.score ?? 0), 0) / validScores.length) : null,
            today: scores[scores.length - 1] ?? null,
          }
        : null,
      insights,
    });
  });

  /** Raw daily score breakdown for transparency ("show inputs"). */
  r.get('/analytics/score', async (req, res) => {
    const { from, to } = query(req, rangeQuerySchema);
    if (diffDays(from, to) > 120) throw badRequest('Score range is limited to 120 days');
    ok(res, await scoreSeries(ownerId(req), from, to, tz(req), req.auth!.dailyMinutes));
  });

  return r;
}
