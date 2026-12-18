import { Router } from 'express';
import { z } from 'zod';
import { addDays, createHabitSchema, dateOnly, habitConsistency, habitLogSchema, habitStreaks, isoDate, toDbDate, updateHabitSchema, type HabitLogStatus } from '@levelup/shared';
import { prisma } from '../db.js';
import { badRequest, body, defined, notFound, ok, param, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { today } from '../services/common.js';

export function habitRoutes() {
  const r = Router();

  /** Habits with logs in [from, to] plus streaks and 30-day consistency. */
  r.get('/habits', async (req, res) => {
    const owner = ownerId(req);
    const todayLocal = today(tz(req));
    const q = query(req, z.object({ from: isoDate.optional(), to: isoDate.optional(), includeInactive: z.enum(['true', 'false']).optional() }));
    const to = q.to ?? todayLocal;
    const from = q.from ?? addDays(to, -30);
    const habits = await prisma.habit.findMany({
      where: { ownerId: owner, ...(q.includeInactive === 'true' ? {} : { active: true }) },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: { logs: { orderBy: { date: 'asc' } } },
    });
    ok(
      res,
      habits.map(({ logs, ...h }) => {
        const map = Object.fromEntries(logs.map((l) => [dateOnly(l.date)!, l.status as HabitLogStatus]));
        const createdOn = dateOnly(h.createdAt)!;
        const window30 = addDays(todayLocal, -29);
        return {
          ...h,
          logs: logs.filter((l) => dateOnly(l.date)! >= from && dateOnly(l.date)! <= to).map((l) => ({ ...l, date: dateOnly(l.date) })),
          streak: habitStreaks(h.scheduledWeekdays, map, todayLocal, createdOn),
          consistency30: habitConsistency(h.scheduledWeekdays, map, createdOn > window30 ? createdOn : window30, todayLocal),
          totalDone: logs.filter((l) => l.status === 'DONE').length,
        };
      }),
    );
  });

  r.post('/habits', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createHabitSchema);
    const max = await prisma.habit.aggregate({ where: { ownerId: owner }, _max: { order: true } });
    ok(
      res,
      await prisma.habit.create({
        data: {
          ownerId: owner,
          title: input.title,
          description: input.description ?? null,
          category: input.category,
          scheduledWeekdays: [...new Set(input.scheduledWeekdays)].sort(),
          targetValue: input.targetValue ?? null,
          unit: input.unit ?? null,
          color: input.color ?? null,
          order: (max._max.order ?? -1) + 1,
        },
      }),
      201,
    );
  });

  r.patch('/habits/:id', async (req, res) => {
    const h = await prisma.habit.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!h) throw notFound('Habit');
    const input = body(req, updateHabitSchema);
    ok(
      res,
      await prisma.habit.update({
        where: { id: h.id },
        data: defined({ ...input, scheduledWeekdays: input.scheduledWeekdays ? [...new Set(input.scheduledWeekdays)].sort() : undefined }),
      }),
    );
  });

  r.delete('/habits/:id', async (req, res) => {
    const h = await prisma.habit.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!h) throw notFound('Habit');
    await prisma.habit.delete({ where: { id: h.id } });
    ok(res, { deleted: true });
  });

  /** Upsert one log per habit per date; status null removes the log. */
  r.post('/habits/:id/logs', async (req, res) => {
    const h = await prisma.habit.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!h) throw notFound('Habit');
    const input = body(req, habitLogSchema);
    if (input.date > today(tz(req))) throw badRequest('You cannot check in for a future date');
    const key = { habitId_date: { habitId: h.id, date: toDbDate(input.date) } };
    if (input.status === null) {
      await prisma.habitLog.deleteMany({ where: { habitId: h.id, date: toDbDate(input.date) } });
      return ok(res, { removed: true });
    }
    ok(
      res,
      await prisma.habitLog.upsert({
        where: key,
        create: { habitId: h.id, date: toDbDate(input.date), status: input.status, value: input.value ?? null, note: input.note ?? null },
        update: { status: input.status, value: input.value ?? null, ...(input.note !== undefined ? { note: input.note } : {}) },
      }),
    );
  });

  return r;
}
