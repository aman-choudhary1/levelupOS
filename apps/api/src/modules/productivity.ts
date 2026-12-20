import { Router } from 'express';
import { z } from 'zod';
import type { TaskCategory as TC } from '@prisma/client';
import { capacity, growthSchema, addDays, dateOnly, diffDays, eachDay, isoDate, localRange, rangeQuerySchema, toDbDate, toLocalDate } from '@levelup/shared';
import { prisma } from '../db.js';
import { badRequest, body, notFound, ok, param, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { today, getSettings } from '../services/common.js';
import { activityCounts, studyMinutesByDay } from '../services/metrics.js';
import { applyDayPlan, loadEnergy, localMinute, previewDayPlan } from '../services/dayplan.js';

export const DISTRACTION_KINDS = ['PHONE', 'SOCIAL', 'YOUTUBE', 'PEOPLE', 'TIRED', 'HUNGRY', 'NOISE', 'THOUGHTS', 'OTHER'] as const;

const category = z.enum(['STUDY', 'PRACTICE', 'CAREER', 'PROJECT', 'PERSONAL', 'HEALTH']);
const previewSchema = z.object({ date: isoDate.optional(), mode: z.enum(['full', 'rest']).optional() });
const applySchema = z.object({
  date: isoDate,
  totalCommitted: z.number().int().min(0).max(24 * 60),
  blocks: z
    .array(
      z.object({
        key: z.string().max(80),
        title: z.string().trim().min(1).max(300),
        startAt: z.string().datetime(),
        minutes: z.number().int().min(5).max(600),
        kind: z.string().max(30),
        category,
        priority: z.number().min(0).max(100),
        taskId: z.string().uuid().nullish(),
        topicId: z.string().uuid().nullish(),
        description: z.string().max(2000).nullish(),
      }),
    )
    .max(60),
});
const shutdownSchema = z.object({
  date: isoDate,
  moveTaskIds: z.array(z.string().uuid()).max(200).default([]),
  tomorrow: z.array(z.string().trim().min(1).max(300)).max(3).default([]),
  highlights: z.string().max(5000).nullish(),
  obstacles: z.string().max(5000).nullish(),
  mood: z.number().int().min(1).max(5).nullish(),
  energy: z.number().int().min(1).max(5).nullish(),
});
const distractionSchema = z.object({ kind: z.enum(DISTRACTION_KINDS), note: z.string().trim().max(500).nullish(), sessionId: z.string().uuid().nullish() });

/** Plans may be made for today or up to a week ahead. */
function checkPlanDate(date: string, todayLocal: string) {
  const d = diffDays(todayLocal, date);
  if (d < 0 || d > 7) throw badRequest('You can plan today or up to 7 days ahead');
}

export function productivityRoutes() {
  const r = Router();

  /* ───────────── Smart daily planner ───────────── */
  r.get('/day-plan/energy', async (req, res) => ok(res, await loadEnergy(ownerId(req), tz(req))));

  r.get('/day-plan/:date', async (req, res) => {
    const date = isoDate.parse(req.params.date);
    const plan = await prisma.dayPlan.findUnique({ where: { ownerId_date: { ownerId: ownerId(req), date: toDbDate(date) } } });
    ok(res, plan ? { date, plannedMinutes: plan.plannedMinutes, replans: plan.replans, appliedAt: plan.appliedAt, shutdownAt: plan.shutdownAt } : null);
  });

  r.post('/day-plan/preview', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const input = body(req, previewSchema);
    const todayLocal = today(zone);
    const date = input.date ?? todayLocal;
    checkPlanDate(date, todayLocal);
    const mode = input.mode ?? (date === todayLocal ? 'rest' : 'full');
    ok(res, await previewDayPlan(owner, zone, req.auth!.dailyMinutes, { date, mode }));
  });

  r.post('/day-plan/apply', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, applySchema);
    checkPlanDate(input.date, today(tz(req)));
    const ids = input.blocks.map((b) => b.taskId).filter((x): x is string => Boolean(x));
    if (ids.length && (await prisma.task.count({ where: { id: { in: ids }, ownerId: owner } })) !== new Set(ids).size) throw notFound('Task');
    const topicIds = [...new Set(input.blocks.map((b) => b.topicId).filter((x): x is string => Boolean(x)))];
    if (topicIds.length && (await prisma.topic.count({ where: { id: { in: topicIds }, subject: { roadmap: { ownerId: owner } } } })) !== topicIds.length) throw notFound('Topic');
    const { preferences } = await getSettings(owner);
    const limit = capacity(preferences.growth ?? growthSchema.parse({}),input.date,req.auth!.dailyMinutes);
    const scheduled = input.blocks.reduce((total,block)=>total+block.minutes,0);
    if (input.totalCommitted > limit || scheduled > limit) throw badRequest('Daily limit exceeded. Check your availability in Today.');
    ok(res, await applyDayPlan(owner, input.date, input.blocks, input.totalCommitted));
  });

  /* ───────────── Evening shutdown ritual ───────────── */
  r.get('/shutdown/summary', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const { date = today(zone) } = query(req, z.object({ date: isoDate.optional() }));
    const { start, end } = localRange(date, date, zone);
    const dbDate = toDbDate(date);
    const [open, doneToday, minutes, counts, plan, distractions, videos, review] = await Promise.all([
      prisma.task.findMany({
        where: { ownerId: owner, dueDate: { lte: dbDate }, status: { in: ['TODO', 'IN_PROGRESS'] } },
        orderBy: [{ priority: 'desc' }, { plannedStart: { sort: 'asc', nulls: 'last' } }],
        select: { id: true, title: true, priority: true, category: true, dueDate: true, plannedStart: true, estimatedMinutes: true, autoPlanDate: true },
        take: 100,
      }),
      prisma.task.findMany({ where: { ownerId: owner, status: 'DONE', completedAt: { gte: start, lt: end } }, select: { id: true, title: true } }),
      studyMinutesByDay(owner, date, date, zone),
      activityCounts(owner, date, date, zone),
      prisma.dayPlan.findUnique({ where: { ownerId_date: { ownerId: owner, date: dbDate } } }),
      prisma.distraction.groupBy({ by: ['kind'], where: { ownerId: owner, createdAt: { gte: start, lt: end } }, _count: { _all: true } }),
      prisma.playlistVideo.count({ where: { playlist: { ownerId: owner }, watchedAt: { gte: start, lt: end } } }),
      prisma.dailyReview.findUnique({ where: { ownerId_date: { ownerId: owner, date: dbDate } } }),
    ]);
    ok(res, {
      date,
      tomorrow: addDays(date, 1),
      focusMinutes: minutes.totalMinutes,
      plannedMinutes: plan?.plannedMinutes ?? null,
      shutdownAt: plan?.shutdownAt ?? null,
      done: doneToday,
      open: open.map((t) => ({ ...t, auto: Boolean(t.autoPlanDate), overdue: dateOnly(t.dueDate)! < date })),
      counts: { ...counts, attempts: undefined, videosWatched: videos },
      distractions: distractions.map((d) => ({ kind: d.kind, count: d._count._all })),
      review: review ? { highlights: review.highlights, obstacles: review.obstacles, mood: review.mood, energy: review.energy } : null,
    });
  });

  r.post('/shutdown', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, shutdownSchema);
    const dbDate = toDbDate(input.date);
    const tomorrow = toDbDate(addDays(input.date, 1));
    const result = await prisma.$transaction(async (tx) => {
      // Generated blocks are rebuilt from their sources tomorrow, so unfinished ones are cleared, not moved.
      const cleared = await tx.task.deleteMany({ where: { ownerId: owner, autoPlanDate: dbDate, status: { in: ['TODO', 'IN_PROGRESS'] } } });
      const moved = input.moveTaskIds.length
        ? await tx.task.updateMany({ where: { id: { in: input.moveTaskIds }, ownerId: owner, autoPlanDate: null, status: { in: ['TODO', 'IN_PROGRESS'] } }, data: { dueDate: tomorrow, plannedStart: null } })
        : { count: 0 };
      for (const title of input.tomorrow) {
        await tx.task.create({ data: { ownerId: owner, title, priority: 'HIGH', category: 'STUDY', dueDate: tomorrow, tags: ['top-3'] } });
      }
      const nextSteps = input.tomorrow.length ? input.tomorrow.map((t, i) => `${i + 1}. ${t}`).join('\n') : undefined;
      const review = {
        ...(input.highlights !== undefined ? { highlights: input.highlights } : {}),
        ...(input.obstacles !== undefined ? { obstacles: input.obstacles } : {}),
        ...(input.mood !== undefined ? { mood: input.mood } : {}),
        ...(input.energy !== undefined ? { energy: input.energy } : {}),
        ...(nextSteps ? { nextSteps } : {}),
      };
      await tx.dailyReview.upsert({ where: { ownerId_date: { ownerId: owner, date: dbDate } }, create: { ownerId: owner, date: dbDate, ...review }, update: review });
      const plan = await tx.dayPlan.findUnique({ where: { ownerId_date: { ownerId: owner, date: dbDate } } });
      if (plan) await tx.dayPlan.update({ where: { id: plan.id }, data: { shutdownAt: new Date() } });
      else {
        const est = await tx.task.aggregate({ where: { ownerId: owner, dueDate: dbDate, status: { not: 'CANCELLED' } }, _sum: { estimatedMinutes: true } });
        await tx.dayPlan.create({ data: { ownerId: owner, date: dbDate, plannedMinutes: est._sum.estimatedMinutes ?? 0, blocks: [], shutdownAt: new Date() } });
      }
      return { moved: moved.count, cleared: cleared.count, createdForTomorrow: input.tomorrow.length };
    });
    ok(res, result);
  });

  /* ───────────── Distraction log ───────────── */
  r.post('/distractions', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, distractionSchema);
    if (input.sessionId && !(await prisma.studySession.count({ where: { id: input.sessionId, ownerId: owner } }))) throw notFound('Session');
    ok(res, await prisma.distraction.create({ data: { ownerId: owner, kind: input.kind, note: input.note ?? null, sessionId: input.sessionId ?? null } }), 201);
  });

  r.delete('/distractions/:id', async (req, res) => {
    const d = await prisma.distraction.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!d) throw notFound('Distraction');
    await prisma.distraction.delete({ where: { id: d.id } });
    ok(res, { deleted: true });
  });

  r.get('/distractions', async (req, res) => {
    const zone = tz(req);
    const { from = today(zone), to = today(zone) } = query(req, z.object({ from: isoDate.optional(), to: isoDate.optional() }));
    const { start, end } = localRange(from, to, zone);
    const rows = await prisma.distraction.findMany({ where: { ownerId: ownerId(req), createdAt: { gte: start, lt: end } }, orderBy: { createdAt: 'desc' }, take: 500 });
    const byKind = DISTRACTION_KINDS.map((k) => ({ kind: k, count: rows.filter((r) => r.kind === k).length })).filter((x) => x.count);
    ok(res, { items: rows, byKind, total: rows.length });
  });

  /* ───────────── Time audit: planned vs actual ───────────── */
  r.get('/time-audit', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const { from, to } = query(req, rangeQuerySchema);
    if (diffDays(from, to) > 120) throw badRequest('Time audit range is limited to 120 days');
    const { start, end } = localRange(from, to, zone);
    const [minutes, plans, tasks, completed, distractions, energy] = await Promise.all([
      studyMinutesByDay(owner, from, to, zone),
      prisma.dayPlan.findMany({ where: { ownerId: owner, date: { gte: toDbDate(from), lte: toDbDate(to) } } }),
      prisma.task.findMany({
        where: { ownerId: owner, dueDate: { gte: toDbDate(from), lte: toDbDate(to) }, status: { not: 'CANCELLED' } },
        select: { dueDate: true, status: true, category: true, estimatedMinutes: true },
      }),
      prisma.task.findMany({
        where: { ownerId: owner, status: 'DONE', completedAt: { gte: start, lt: end }, estimatedMinutes: { gt: 0 } },
        select: { id: true, title: true, category: true, estimatedMinutes: true, studySessions: { where: { status: 'FINISHED' }, select: { activeSeconds: true } } },
      }),
      prisma.distraction.findMany({ where: { ownerId: owner, createdAt: { gte: start, lt: end } }, select: { kind: true, createdAt: true } }),
      loadEnergy(owner, zone),
    ]);
    const planByDay = new Map(plans.map((p) => [dateOnly(p.date)!, p]));
    const days = eachDay(from, to).map((date) => {
      const dayTasks = tasks.filter((t) => dateOnly(t.dueDate) === date);
      const estimate = dayTasks.reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0);
      const actual = minutes.days.find((d) => d.date === date)?.minutes ?? 0;
      return {
        date,
        plannedMinutes: planByDay.get(date)?.plannedMinutes ?? estimate,
        actualMinutes: actual,
        tasksPlanned: dayTasks.length,
        tasksDone: dayTasks.filter((t) => t.status === 'DONE').length,
        distractions: distractions.filter((d) => toLocalDate(d.createdAt, zone) === date).length,
        planned: planByDay.has(date),
        shutdown: Boolean(planByDay.get(date)?.shutdownAt),
      };
    });
    const categories: TC[] = ['STUDY', 'PRACTICE', 'CAREER', 'PROJECT', 'PERSONAL', 'HEALTH'];
    const byCategory = categories
      .map((c) => ({
        category: c,
        plannedMinutes: tasks.filter((t) => t.category === c).reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0),
        actualMinutes: minutes.byCategory.find((x) => x.category === c)?.minutes ?? 0,
      }))
      .filter((c) => c.plannedMinutes || c.actualMinutes);
    const measured = completed
      .map((t) => ({ id: t.id, title: t.title, category: t.category, estimated: t.estimatedMinutes!, actual: Math.round(t.studySessions.reduce((s, x) => s + x.activeSeconds, 0) / 60) }))
      .filter((t) => t.actual > 0);
    const estimateAccuracy = categories
      .map((c) => {
        const l = measured.filter((m) => m.category === c);
        const est = l.reduce((s, m) => s + m.estimated, 0);
        const act = l.reduce((s, m) => s + m.actual, 0);
        return { category: c, tasks: l.length, estimated: est, actual: act, ratio: est ? Math.round((act / est) * 100) / 100 : null };
      })
      .filter((x) => x.tasks);
    const underestimated = [...measured].map((m) => ({ ...m, ratio: Math.round((m.actual / m.estimated) * 100) / 100 })).sort((a, b) => b.ratio - a.ratio).filter((m) => m.ratio > 1.2).slice(0, 6);
    const byKind = DISTRACTION_KINDS.map((k) => ({ kind: k, count: distractions.filter((d) => d.kind === k).length })).filter((x) => x.count).sort((a, b) => b.count - a.count);
    const byHour = new Array(24).fill(0);
    distractions.forEach((d) => byHour[Math.floor(localMinute(d.createdAt, zone) / 60)]++);

    const plannedTotal = days.reduce((s, d) => s + d.plannedMinutes, 0);
    const actualTotal = days.reduce((s, d) => s + d.actualMinutes, 0);
    const adherence = plannedTotal ? Math.round((actualTotal / plannedTotal) * 100) : null;
    const insights: { tone: 'positive' | 'neutral' | 'warning'; text: string }[] = [];
    if (adherence !== null) insights.push({ tone: adherence >= 80 ? 'positive' : adherence >= 50 ? 'neutral' : 'warning', text: `You focused ${adherence}% of the time you planned (${Math.round(actualTotal / 6) / 10}h of ${Math.round(plannedTotal / 6) / 10}h).` });
    const worst = [...estimateAccuracy].filter((e) => e.ratio !== null).sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0))[0];
    if (worst && (worst.ratio ?? 0) > 1.2) insights.push({ tone: 'warning', text: `${worst.category.toLowerCase()} tasks take ${worst.ratio}× your estimate — plan ${Math.round(((worst.ratio ?? 1) - 1) * 100)}% more time for them.` });
    if (byKind[0]) {
      const peak = byHour.indexOf(Math.max(...byHour));
      insights.push({ tone: 'warning', text: `Biggest time-killer: ${byKind[0].kind.toLowerCase()} (${byKind[0].count}×). Most distractions happen around ${String(peak).padStart(2, '0')}:00.` });
    }
    if (energy.personalized) insights.push({ tone: 'neutral', text: `Your best focus hours: ${energy.peakHours.map((h) => `${String(h).padStart(2, '0')}:00`).join(', ')}. The planner puts deep work there.` });
    const plannedDays = days.filter((d) => d.planned).length;
    if (days.length >= 7 && plannedDays < days.length / 2) insights.push({ tone: 'neutral', text: `You planned ${plannedDays} of ${days.length} days. Planning the day first usually adds focused hours.` });

    ok(res, {
      range: { from, to },
      totals: { plannedMinutes: plannedTotal, actualMinutes: actualTotal, adherence, plannedDays, shutdownDays: days.filter((d) => d.shutdown).length, distractions: distractions.length },
      days,
      byCategory,
      estimateAccuracy,
      underestimated,
      distractions: { byKind, byHour },
      energy,
      insights,
    });
  });

  return r;
}
