import { Router } from 'express';
import { z } from 'zod';
import { addDays, diffDays, isoDate, toDbDate, toLocalDate, dateOnly, tutorPromptSchema, tutorReportSchema } from '@levelup/shared';
import { prisma } from '../db.js';
import { badRequest, body, notFound, ok, param, parse, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { getSettings } from '../services/common.js';
import { createCumulativeTest, createDiagnostic, examPlanView, examRoadmap, recomputeMastery, recordPlanMove, reschedule, scheduleAroundRest, subjectPerformance } from '../services/examplan.js';
import { createTutorPrompt, importTutorReport, tutorAudit, tutorWorkspace } from '../services/exam-tutor.js';

const dayNumber = z.coerce.number().int().min(1).max(60);

const settingsSchema = z
  .object({
    /** New date for the first not-yet-done plan day (completed days never move). */
    startDate: isoDate.optional(),
    dailyMinutes: z.number().int().min(60).max(720).optional(),
    examDate: isoDate.nullable().optional(),
    masteryThreshold: z.number().int().min(60).max(100).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export function examPlanRoutes() {
  const r = Router();

  r.get('/exam/tutor', async (req, res) => {
    const { day } = query(req, z.object({ day: dayNumber.optional() }));
    const { workspace } = await tutorWorkspace(ownerId(req), tz(req), req.auth!.dailyMinutes, day);
    ok(res, workspace);
  });
  r.post('/exam/tutor/:day/prompt', async (req, res) => {
    ok(res, await createTutorPrompt(ownerId(req), tz(req), req.auth!.dailyMinutes, parse(dayNumber, req.params.day), body(req, tutorPromptSchema)), 201);
  });
  r.post('/exam/tutor/import', async (req, res) => {
    const { report, confirmation } = body(req, z.object({ report: tutorReportSchema, confirmation: z.string().regex(/^[0-9a-f]{64}$/).optional() }));
    ok(res, await importTutorReport(ownerId(req), tz(req), report, confirmation));
  });
  r.get('/exam/curriculum-audit', (req, res) => ok(res, tutorAudit(req.auth!.dailyMinutes)));

  /** Full 60-day plan with session breakdowns, mastery and coverage. */
  r.get('/exam/plan', async (req, res) => ok(res, await examPlanView(ownerId(req), tz(req), req.auth!.dailyMinutes)));

  r.post('/exam/plan/reschedule', async (req, res) => {
    const { strategy, apply } = body(req, z.object({ strategy: z.enum(['absorb', 'shift']).default('absorb'), apply: z.boolean().default(false) }));
    ok(res, await reschedule(ownerId(req), tz(req), strategy, apply));
  });

  /** Change preparation start date, daily study budget and target exam date. */
  r.patch('/exam/plan/settings', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const input = body(req, settingsSchema);
    const rm = await examRoadmap(owner);
    const { preferences, scoreWeights } = await getSettings(owner);
    let moved = 0;
    if (input.startDate) {
      const days = await prisma.planDay.findMany({ where: { roadmapId: rm.id }, orderBy: { dayNumber: 'asc' } });
      const lastDone = days.filter((d) => d.status !== 'PENDING').reduce<string | null>((m, d) => (m && m > dateOnly(d.date)! ? m : dateOnly(d.date)!), null);
      if (lastDone && input.startDate <= lastDone) throw badRequest(`Start must be after your last completed day (${lastDone})`);
      const ordered = days.filter((d) => d.status === 'PENDING');
      const changes = scheduleAroundRest(ordered.map((d, i) => ({ id: d.id, from: dateOnly(d.date)!, to: addDays(input.startDate!, i) })), preferences.examRestDates);
      await prisma.$transaction(async (tx) => {
        for (const change of changes) await recordPlanMove(tx, change, 'start date');
        if (changes.length) await tx.roadmap.update({ where: { id: rm.id }, data: {
          startDate: toDbDate(changes[0].to), targetDate: toDbDate(changes.at(-1)!.to), customized: true,
        } });
      });
      moved = changes.length;
    }
    if (input.dailyMinutes) await prisma.user.update({ where: { id: owner }, data: { dailyMinutes: input.dailyMinutes } });
    if (input.examDate !== undefined || input.masteryThreshold !== undefined) {
      const next = { ...preferences,
        examDate: input.examDate === undefined ? preferences.examDate : input.examDate,
        examMasteryThreshold: input.masteryThreshold ?? preferences.examMasteryThreshold,
      };
      await prisma.settings.upsert({ where: { ownerId: owner }, create: { ownerId: owner, preferences: next, scoreWeights: { ...scoreWeights } }, update: { preferences: next } });
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner }, select: { dailyMinutes: true } });
    const view = await examPlanView(owner, zone, user.dailyMinutes);
    ok(res, { moved, planStart: view.planStart, planEnd: view.planEnd, examDate: view.examDate, examBufferDays: view.examBufferDays, budget: view.budget, today: toLocalDate(new Date(), zone), daysToExam: view.examDate ? diffDays(toLocalDate(new Date(), zone), view.examDate) : null });
  });

  r.post('/exam/plan/rest', async (req, res) => {
    const owner = ownerId(req);
    const { from, to } = body(req, z.object({ from: isoDate, to: isoDate }));
    const length = diffDays(from, to) + 1;
    if (from < toLocalDate(new Date(), tz(req)) || length < 1 || length > 60) throw badRequest('Choose a future rest period of 1 to 60 days');
    const roadmap = await examRoadmap(owner);
    const { preferences, scoreWeights } = await getSettings(owner);
    const reserved = [...new Set([...preferences.examRestDates, ...Array.from({ length }, (_, i) => addDays(from, i))])].sort();
    if (reserved.length > 180) throw badRequest('The plan allows up to 180 rest dates');
    const days = await prisma.planDay.findMany({ where: { roadmapId: roadmap.id }, orderBy: [{ date: 'asc' }, { dayNumber: 'asc' }] });
    const pending = days.filter((d) => d.status === 'PENDING' && dateOnly(d.date)! >= from);
    const history = days.filter((d) => d.status === 'DONE').map((d) => dateOnly(d.date)!);
    const moves = scheduleAroundRest(pending.map((d) => ({ id: d.id, from: dateOnly(d.date)!, to: dateOnly(d.date)! })), [...reserved, ...history]);
    await prisma.$transaction(async (tx) => {
      for (const move of moves) await recordPlanMove(tx, move, 'rest period');
      const next = { ...preferences, examRestDates: reserved };
      await tx.settings.upsert({ where: { ownerId: owner }, create: { ownerId: owner, preferences: next, scoreWeights: { ...scoreWeights } }, update: { preferences: next } });
      const end = moves.at(-1)?.to;
      if (end) await tx.roadmap.update({ where: { id: roadmap.id }, data: { targetDate: toDbDate(end) } });
    });
    ok(res, { moved: moves.filter((m) => m.from !== m.to).length, restDates: reserved });
  });

  r.patch('/exam/plan/day/:id/date', async (req, res) => {
    const owner = ownerId(req);
    const { date } = body(req, z.object({ date: isoDate }));
    const roadmap = await examRoadmap(owner);
    const { preferences } = await getSettings(owner);
    const days = await prisma.planDay.findMany({ where: { roadmapId: roadmap.id } });
    const day = days.find((d) => d.id === param(req));
    if (!day) throw notFound('Study day');
    if (day.status !== 'PENDING') throw badRequest('Only pending study days can move');
    if (date < toLocalDate(new Date(), tz(req)) || preferences.examRestDates.includes(date) ||
        days.some((d) => d.id !== day.id && d.status !== 'SKIPPED' && dateOnly(d.date) === date)) throw badRequest('Choose an available study date');
    await prisma.$transaction(async (tx) => {
      await recordPlanMove(tx, { id: day.id, from: dateOnly(day.date)!, to: date }, 'manual change');
      const end = days.map((d) => d.id === day.id ? date : dateOnly(d.date)!).sort().at(-1)!;
      await tx.roadmap.update({ where: { id: roadmap.id }, data: { targetDate: toDbDate(end) } });
    });
    ok(res, { date });
  });

  r.post('/exam/diagnostic', async (req, res) => ok(res, await createDiagnostic(ownerId(req)), 201));

  r.post('/exam/checkpoint/:id/test', async (req, res) => ok(res, await createCumulativeTest(ownerId(req), param(req)), 201));

  r.get('/exam/subject-performance', async (req, res) => ok(res, await subjectPerformance(ownerId(req), tz(req))));

  r.post('/exam/mastery/recompute', async (req, res) => ok(res, await recomputeMastery(ownerId(req), tz(req))));

  /** Owner-only flag: "I checked this topic against the official syllabus". Never set automatically. */
  r.patch('/topics/:id/verification', async (req, res) => {
    const { officiallyVerified } = body(req, z.object({ officiallyVerified: z.boolean() }));
    const t = await prisma.topic.findFirst({ where: { id: param(req), subject: { roadmap: { ownerId: ownerId(req) } } } });
    if (!t) throw notFound('Topic');
    ok(res, await prisma.topic.update({ where: { id: t.id }, data: { officiallyVerified } }));
  });

  return r;
}
