import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, Task } from '@prisma/client';
import {
  addDays,
  createGoalSchema,
  createRecurringSchema,
  createTaskSchema,
  dailyReviewSchema,
  dateOnly,
  diffDays,
  isoDate,
  percent,
  recurrenceDates,
  recurrenceRuleSchema,
  startOfLocalDay,
  startOfWeek,
  taskQuerySchema,
  toDbDate,
  updateGoalSchema,
  updateRecurringSchema,
  updateTaskSchema,
  weeklyReviewSchema,
  type RecurrenceRule,
} from '@levelup/shared';
import { prisma } from '../db.js';
import { badRequest, body, defined, notFound, ok, param, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { dbDate, today } from '../services/common.js';
import { activityCounts, habitSummary, studyMinutesByDay } from '../services/metrics.js';

const taskInclude = {
  topic: { select: { id: true, title: true } },
  project: { select: { id: true, title: true } },
  job: { select: { id: true, company: true, role: true } },
  goal: { select: { id: true, title: true } },
  recurringTemplate: { select: { id: true, title: true } },
} satisfies Prisma.TaskInclude;

async function validateTaskLinks(owner: string, i: { topicId?: string | null; projectId?: string | null; jobId?: string | null; goalId?: string | null }) {
  if (i.topicId && !(await prisma.topic.count({ where: { id: i.topicId, subject: { roadmap: { ownerId: owner } } } }))) throw notFound('Topic');
  if (i.projectId && !(await prisma.project.count({ where: { id: i.projectId, ownerId: owner } }))) throw notFound('Project');
  if (i.jobId && !(await prisma.jobApplication.count({ where: { id: i.jobId, ownerId: owner } }))) throw notFound('Application');
  if (i.goalId && !(await prisma.goal.count({ where: { id: i.goalId, ownerId: owner } }))) throw notFound('Goal');
}

/** Idempotently create tasks for recurring templates within [from, to] (unique template+date). */
export async function materializeRecurring(owner: string, from: string, to: string, zone: string) {
  if (diffDays(from, to) > 93) to = addDays(from, 93);
  const templates = await prisma.recurringTemplate.findMany({ where: { ownerId: owner, active: true } });
  const rows: Prisma.TaskCreateManyInput[] = [];
  for (const t of templates) {
    const parsed = recurrenceRuleSchema.safeParse(t.rule);
    if (!parsed.success) continue;
    for (const date of recurrenceDates(parsed.data as RecurrenceRule, dateOnly(t.startDate)!, dateOnly(t.endDate), from, to)) {
      let plannedStart: Date | null = null;
      if (t.plannedTime) {
        const [h, m] = t.plannedTime.split(':').map(Number);
        plannedStart = new Date(startOfLocalDay(date, zone).getTime() + (h * 60 + m) * 60_000);
      }
      rows.push({
        ownerId: owner,
        title: t.title,
        priority: t.priority,
        category: t.category,
        estimatedMinutes: t.estimatedMinutes,
        topicId: t.topicId,
        dueDate: toDbDate(date),
        plannedStart,
        recurringTemplateId: t.id,
        recurrenceDate: toDbDate(date),
      });
    }
  }
  if (rows.length) await prisma.task.createMany({ data: rows, skipDuplicates: true });
}

function goalProgress(g: { targetValue: number | null; currentValue: number | null; status: string; tasks: { status: string }[]; roadmapPercent: number | null }) {
  if (g.status === 'COMPLETED') return 100;
  if (g.roadmapPercent !== null) return g.roadmapPercent;
  if (g.targetValue) return percent(g.currentValue ?? 0, g.targetValue);
  const active = g.tasks.filter((t) => t.status !== 'CANCELLED');
  return percent(active.filter((t) => t.status === 'DONE').length, active.length);
}

export function plannerRoutes() {
  const r = Router();

  /* ───── tasks ───── */
  r.get('/tasks', async (req, res) => {
    const owner = ownerId(req);
    const q = query(req, taskQuerySchema);
    if (q.from && q.to) {
      if (q.from > q.to) throw badRequest('from must be before to');
      await materializeRecurring(owner, q.from, q.to, tz(req));
    }
    const where: Prisma.TaskWhereInput = {
      ownerId: owner,
      ...(q.inbox ? { dueDate: null, projectId: null, status: { in: ['TODO', 'IN_PROGRESS'] } } : {}),
      ...(q.from || q.to ? { dueDate: { ...(q.from ? { gte: toDbDate(q.from) } : {}), ...(q.to ? { lte: toDbDate(q.to) } : {}) } } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.projectId ? { projectId: q.projectId } : {}),
      ...(q.goalId ? { goalId: q.goalId } : {}),
      ...(q.includeDone ? {} : { status: { notIn: ['DONE', 'CANCELLED'] } }),
      ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    ok(
      res,
      await prisma.task.findMany({
        where,
        include: taskInclude,
        orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { plannedStart: { sort: 'asc', nulls: 'last' } }, { order: 'asc' }, { createdAt: 'asc' }],
        take: 1000,
      }),
    );
  });

  /** Overdue open tasks (before today). */
  r.get('/tasks/overdue', async (req, res) => {
    ok(
      res,
      await prisma.task.findMany({
        where: { ownerId: ownerId(req), dueDate: { lt: toDbDate(today(tz(req))) }, status: { in: ['TODO', 'IN_PROGRESS'] } },
        include: taskInclude,
        orderBy: { dueDate: 'asc' },
        take: 200,
      }),
    );
  });

  r.post('/tasks', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createTaskSchema);
    await validateTaskLinks(owner, input);
    const task = await prisma.task.create({
      data: {
        ownerId: owner,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        priority: input.priority,
        category: input.category,
        dueDate: dbDate(input.dueDate),
        plannedStart: input.plannedStart ? new Date(input.plannedStart) : null,
        estimatedMinutes: input.estimatedMinutes ?? null,
        topicId: input.topicId ?? null,
        projectId: input.projectId ?? null,
        jobId: input.jobId ?? null,
        goalId: input.goalId ?? null,
        tags: input.tags,
        completedAt: input.status === 'DONE' ? new Date() : null,
      },
      include: taskInclude,
    });
    ok(res, task, 201);
  });

  r.patch('/tasks/:id', async (req, res) => {
    const owner = ownerId(req);
    const t = await prisma.task.findFirst({ where: { id: param(req), ownerId: owner } });
    if (!t) throw notFound('Task');
    const input = body(req, updateTaskSchema);
    await validateTaskLinks(owner, input);
    const data: Prisma.TaskUncheckedUpdateInput = defined({
      ...input,
      dueDate: dbDate(input.dueDate),
      plannedStart: input.plannedStart === undefined ? undefined : input.plannedStart ? new Date(input.plannedStart) : null,
    });
    if (input.status && input.status !== t.status) data.completedAt = input.status === 'DONE' ? new Date() : null;
    ok(res, await prisma.task.update({ where: { id: t.id }, data, include: taskInclude }));
  });

  /** Recurring occurrences are cancelled (not deleted) so they are not regenerated. */
  r.delete('/tasks/:id', async (req, res) => {
    const t: Task | null = await prisma.task.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!t) throw notFound('Task');
    if (t.recurringTemplateId) {
      return ok(res, await prisma.task.update({ where: { id: t.id }, data: { status: 'CANCELLED' } }));
    }
    await prisma.task.delete({ where: { id: t.id } });
    ok(res, { deleted: true });
  });

  /** Move every open overdue task to a date (default today). */
  r.post('/tasks/reschedule-overdue', async (req, res) => {
    const { date } = body(req, z.object({ date: isoDate.optional() }));
    const target = date ?? today(tz(req));
    const result = await prisma.task.updateMany({
      where: { ownerId: ownerId(req), dueDate: { lt: toDbDate(today(tz(req))) }, status: { in: ['TODO', 'IN_PROGRESS'] }, recurringTemplateId: null },
      data: { dueDate: toDbDate(target) },
    });
    ok(res, { moved: result.count });
  });

  /* ───── recurring templates ───── */
  r.get('/recurring', async (req, res) => {
    ok(res, await prisma.recurringTemplate.findMany({ where: { ownerId: ownerId(req) }, orderBy: { createdAt: 'asc' }, include: { topic: { select: { id: true, title: true } } } }));
  });

  r.post('/recurring', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createRecurringSchema);
    await validateTaskLinks(owner, { topicId: input.topicId });
    const t = await prisma.recurringTemplate.create({
      data: {
        ownerId: owner,
        title: input.title,
        priority: input.priority,
        category: input.category,
        estimatedMinutes: input.estimatedMinutes ?? null,
        plannedTime: input.plannedTime ?? null,
        rule: input.rule,
        startDate: toDbDate(input.startDate),
        endDate: dbDate(input.endDate),
        active: input.active,
        topicId: input.topicId ?? null,
      },
    });
    ok(res, t, 201);
  });

  r.patch('/recurring/:id', async (req, res) => {
    const owner = ownerId(req);
    const t = await prisma.recurringTemplate.findFirst({ where: { id: param(req), ownerId: owner } });
    if (!t) throw notFound('Recurring task');
    const input = body(req, updateRecurringSchema);
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.recurringTemplate.update({
        where: { id: t.id },
        data: defined({ ...input, startDate: dbDate(input.startDate) ?? undefined, endDate: dbDate(input.endDate) }),
      });
      // Future, not-yet-started occurrences are regenerated from the new definition.
      await tx.task.deleteMany({
        where: { recurringTemplateId: t.id, status: 'TODO', dueDate: { gte: toDbDate(today(tz(req))) } },
      });
      return u;
    });
    ok(res, updated);
  });

  r.delete('/recurring/:id', async (req, res) => {
    const t = await prisma.recurringTemplate.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!t) throw notFound('Recurring task');
    await prisma.$transaction([
      prisma.task.deleteMany({ where: { recurringTemplateId: t.id, status: 'TODO', dueDate: { gte: toDbDate(today(tz(req))) } } }),
      prisma.recurringTemplate.delete({ where: { id: t.id } }),
    ]);
    ok(res, { deleted: true });
  });

  /* ───── goals ───── */
  r.get('/goals', async (req, res) => {
    const owner = ownerId(req);
    const goals = await prisma.goal.findMany({
      where: { ownerId: owner },
      orderBy: [{ status: 'asc' }, { targetDate: { sort: 'asc', nulls: 'last' } }],
      include: {
        tasks: { select: { id: true, title: true, status: true, dueDate: true } },
        roadmap: { select: { id: true, title: true, subjects: { where: { archivedAt: null }, select: { topics: { where: { archivedAt: null }, select: { status: true } } } } } },
      },
    });
    ok(
      res,
      goals.map(({ roadmap, ...g }) => {
        const statuses = roadmap?.subjects.flatMap((s) => s.topics.map((t) => t.status)) ?? [];
        const roadmapPercent = roadmap ? percent(statuses.filter((s) => s === 'COMPLETED' || s === 'MASTERED').length, statuses.length) : null;
        return { ...g, roadmap: roadmap ? { id: roadmap.id, title: roadmap.title } : null, progress: goalProgress({ ...g, roadmapPercent }) };
      }),
    );
  });

  r.post('/goals', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createGoalSchema);
    if (input.roadmapId && !(await prisma.roadmap.count({ where: { id: input.roadmapId, ownerId: owner } }))) throw notFound('Roadmap');
    ok(
      res,
      await prisma.goal.create({
        data: {
          ownerId: owner,
          title: input.title,
          description: input.description ?? null,
          targetDate: dbDate(input.targetDate),
          status: input.status,
          horizon: input.horizon,
          metricLabel: input.metricLabel ?? null,
          targetValue: input.targetValue ?? null,
          currentValue: input.currentValue ?? null,
          roadmapId: input.roadmapId ?? null,
        },
      }),
      201,
    );
  });

  r.patch('/goals/:id', async (req, res) => {
    const owner = ownerId(req);
    const g = await prisma.goal.findFirst({ where: { id: param(req), ownerId: owner } });
    if (!g) throw notFound('Goal');
    const input = body(req, updateGoalSchema);
    if (input.roadmapId && !(await prisma.roadmap.count({ where: { id: input.roadmapId, ownerId: owner } }))) throw notFound('Roadmap');
    const data: Prisma.GoalUncheckedUpdateInput = defined({ ...input, targetDate: dbDate(input.targetDate) });
    if (input.status && input.status !== g.status) data.completedAt = input.status === 'COMPLETED' ? new Date() : null;
    ok(res, await prisma.goal.update({ where: { id: g.id }, data }));
  });

  r.delete('/goals/:id', async (req, res) => {
    const g = await prisma.goal.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!g) throw notFound('Goal');
    await prisma.goal.delete({ where: { id: g.id } });
    ok(res, { deleted: true });
  });

  /* ───── daily journal ───── */
  r.get('/daily-reviews', async (req, res) => {
    const q = query(req, z.object({ from: isoDate, to: isoDate }));
    ok(
      res,
      await prisma.dailyReview.findMany({
        where: { ownerId: ownerId(req), date: { gte: toDbDate(q.from), lte: toDbDate(q.to) } },
        orderBy: { date: 'desc' },
      }),
    );
  });

  r.get('/daily-reviews/:date', async (req, res) => {
    const date = isoDate.parse(req.params.date);
    ok(res, await prisma.dailyReview.findUnique({ where: { ownerId_date: { ownerId: ownerId(req), date: toDbDate(date) } } }));
  });

  r.put('/daily-reviews/:date', async (req, res) => {
    const owner = ownerId(req);
    const parsed = isoDate.safeParse(req.params.date);
    if (!parsed.success) throw badRequest('Invalid date');
    const input = body(req, dailyReviewSchema);
    const data = defined(input);
    ok(
      res,
      await prisma.dailyReview.upsert({
        where: { ownerId_date: { ownerId: owner, date: toDbDate(parsed.data) } },
        create: { ownerId: owner, date: toDbDate(parsed.data), ...data },
        update: data,
      }),
    );
  });

  /* ───── weekly review (auto stats + reflections) ───── */
  r.get('/weekly-reviews/:weekStart', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const parsed = isoDate.safeParse(req.params.weekStart);
    if (!parsed.success) throw badRequest('Invalid date');
    const weekStart = startOfWeek(parsed.data);
    const weekEnd = addDays(weekStart, 6);
    const [saved, minutes, counts, habits, tasksPlanned, journal] = await Promise.all([
      prisma.weeklyReview.findUnique({ where: { ownerId_weekStart: { ownerId: owner, weekStart: toDbDate(weekStart) } } }),
      studyMinutesByDay(owner, weekStart, weekEnd, zone),
      activityCounts(owner, weekStart, weekEnd, zone),
      habitSummary(owner, weekStart, weekEnd),
      prisma.task.count({ where: { ownerId: owner, dueDate: { gte: toDbDate(weekStart), lte: toDbDate(weekEnd) }, status: { not: 'CANCELLED' } } }),
      prisma.dailyReview.findMany({ where: { ownerId: owner, date: { gte: toDbDate(weekStart), lte: toDbDate(weekEnd) } }, orderBy: { date: 'asc' } }),
    ]);
    ok(res, {
      weekStart,
      weekEnd,
      review: saved,
      stats: {
        studyMinutes: minutes.totalMinutes,
        days: minutes.days,
        byRoadmap: minutes.byRoadmap,
        tasksPlanned,
        ...counts,
        attempts: counts.attempts.map((a) => ({ title: a.test.title, type: a.test.type, score: (a.scoreQuarters ?? 0) / 4, maxScore: a.maxScore, submittedAt: a.submittedAt })),
        habits,
      },
      journal: journal.map((j) => ({ date: j.date, mood: j.mood, energy: j.energy, highlights: j.highlights })),
    });
  });

  r.put('/weekly-reviews/:weekStart', async (req, res) => {
    const owner = ownerId(req);
    const parsed = isoDate.safeParse(req.params.weekStart);
    if (!parsed.success) throw badRequest('Invalid date');
    const weekStart = toDbDate(startOfWeek(parsed.data));
    const data = defined(body(req, weeklyReviewSchema));
    ok(
      res,
      await prisma.weeklyReview.upsert({
        where: { ownerId_weekStart: { ownerId: owner, weekStart } },
        create: { ownerId: owner, weekStart, ...data },
        update: data,
      }),
    );
  });

  return r;
}
