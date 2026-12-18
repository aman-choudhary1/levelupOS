import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { createInterviewSchema, createJobSchema, jobQuerySchema, jobStatusSchema, updateInterviewSchema, updateJobSchema } from '@levelup/shared';
import { prisma } from '../db.js';
import { body, defined, notFound, ok, param, query } from '../lib/http.js';
import { ownerId } from '../middleware.js';
import { dbDate, today } from '../services/common.js';
import { tz } from '../middleware.js';

async function own(owner: string, id: string) {
  const j = await prisma.jobApplication.findFirst({ where: { id, ownerId: owner } });
  if (!j) throw notFound('Application');
  return j;
}

/** Map validated input to Prisma data (date-only fields converted). No automatic applying ever happens here. */
function jobData(input: Partial<ReturnType<typeof createJobSchema.parse>>) {
  return defined({
    company: input.company,
    role: input.role,
    location: input.location,
    workMode: input.workMode,
    url: input.url,
    description: input.description,
    salaryText: input.salaryText,
    salaryMin: input.salaryMin,
    salaryMax: input.salaryMax,
    appliedDate: dbDate(input.appliedDate),
    followUpDate: dbDate(input.followUpDate),
    resumeRef: input.resumeRef,
    source: input.source,
    recruiterName: input.recruiterName,
    recruiterEmail: input.recruiterEmail === '' ? null : input.recruiterEmail,
    recruiterPhone: input.recruiterPhone,
    rejectionReason: input.rejectionReason,
    offerAmount: input.offerAmount,
    offerDeadline: dbDate(input.offerDeadline),
    offerDecision: input.offerDecision,
    priority: input.priority,
    notes: input.notes,
    tags: input.tags,
  });
}

export function jobRoutes() {
  const r = Router();

  r.get('/jobs', async (req, res) => {
    const q = query(req, jobQuerySchema);
    const where: Prisma.JobApplicationWhereInput = {
      ownerId: ownerId(req),
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            OR: [
              { company: { contains: q.q, mode: 'insensitive' } },
              { role: { contains: q.q, mode: 'insensitive' } },
              { location: { contains: q.q, mode: 'insensitive' } },
              { tags: { has: q.q } },
            ],
          }
        : {}),
    };
    const jobs = await prisma.jobApplication.findMany({
      where,
      orderBy: [
        q.sort === 'appliedDate' || q.sort === 'followUpDate' ? { [q.sort]: { sort: q.dir, nulls: 'last' } } : { [q.sort]: q.dir },
        { createdAt: 'desc' },
      ],
      include: {
        interviews: { orderBy: { scheduledAt: 'asc' }, select: { id: true, name: true, scheduledAt: true, outcome: true } },
        _count: { select: { events: true, tasks: true } },
      },
      take: 1000,
    });
    ok(res, jobs);
  });

  r.post('/jobs', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createJobSchema);
    const data = jobData(input);
    const appliedDate = data.appliedDate ?? (input.status !== 'SAVED' ? dbDate(today(tz(req))) : null);
    const job = await prisma.jobApplication.create({
      data: {
        ...(data as Prisma.JobApplicationUncheckedCreateInput),
        ownerId: owner,
        company: input.company,
        role: input.role,
        status: input.status,
        appliedDate,
        events: { create: { fromStatus: null, toStatus: input.status, note: 'Created' } },
      },
    });
    ok(res, job, 201);
  });

  r.get('/jobs/:id', async (req, res) => {
    const j = await own(ownerId(req), param(req));
    ok(
      res,
      await prisma.jobApplication.findUniqueOrThrow({
        where: { id: j.id },
        include: {
          events: { orderBy: { changedAt: 'asc' } },
          interviews: { orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }] },
          tasks: { where: { status: { not: 'CANCELLED' } }, orderBy: { dueDate: 'asc' } },
        },
      }),
    );
  });

  r.patch('/jobs/:id', async (req, res) => {
    const j = await own(ownerId(req), param(req));
    const input = body(req, updateJobSchema);
    const { status, ...rest } = input;
    const updated = await prisma.$transaction(async (tx) => {
      if (status && status !== j.status) {
        await tx.jobStatusEvent.create({ data: { jobId: j.id, fromStatus: j.status, toStatus: status } });
      }
      return tx.jobApplication.update({
        where: { id: j.id },
        data: {
          ...jobData(rest),
          ...(status ? { status } : {}),
          ...(status && status !== 'SAVED' && !j.appliedDate && rest.appliedDate === undefined ? { appliedDate: dbDate(today(tz(req))) } : {}),
        },
      });
    });
    ok(res, updated);
  });

  /** Move between pipeline stages, recording history. */
  r.post('/jobs/:id/status', async (req, res) => {
    const j = await own(ownerId(req), param(req));
    const { status, note } = body(req, jobStatusSchema);
    if (status === j.status) return ok(res, j);
    const updated = await prisma.$transaction(async (tx) => {
      await tx.jobStatusEvent.create({ data: { jobId: j.id, fromStatus: j.status, toStatus: status, note: note ?? null } });
      return tx.jobApplication.update({
        where: { id: j.id },
        data: { status, ...(status !== 'SAVED' && !j.appliedDate ? { appliedDate: dbDate(today(tz(req))) } : {}) },
      });
    });
    ok(res, updated);
  });

  r.delete('/jobs/:id', async (req, res) => {
    const j = await own(ownerId(req), param(req));
    if (req.query.hard === 'true') {
      await prisma.jobApplication.delete({ where: { id: j.id } });
      return ok(res, { deleted: true });
    }
    ok(res, await prisma.jobApplication.update({ where: { id: j.id }, data: { archivedAt: j.archivedAt ? null : new Date() } }));
  });

  r.post('/jobs/:id/interviews', async (req, res) => {
    const j = await own(ownerId(req), param(req));
    const input = body(req, createInterviewSchema);
    ok(
      res,
      await prisma.interviewRound.create({
        data: {
          jobId: j.id,
          name: input.name,
          type: input.type ?? null,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          outcome: input.outcome,
          interviewer: input.interviewer ?? null,
          feedback: input.feedback ?? null,
          notes: input.notes ?? null,
        },
      }),
      201,
    );
  });

  r.patch('/interviews/:id', async (req, res) => {
    const iv = await prisma.interviewRound.findFirst({ where: { id: param(req), job: { ownerId: ownerId(req) } } });
    if (!iv) throw notFound('Interview');
    const input = body(req, updateInterviewSchema);
    ok(
      res,
      await prisma.interviewRound.update({
        where: { id: iv.id },
        data: defined({
          ...input,
          scheduledAt: input.scheduledAt === undefined ? undefined : input.scheduledAt ? new Date(input.scheduledAt) : null,
        }),
      }),
    );
  });

  r.delete('/interviews/:id', async (req, res) => {
    const iv = await prisma.interviewRound.findFirst({ where: { id: param(req), job: { ownerId: ownerId(req) } } });
    if (!iv) throw notFound('Interview');
    await prisma.interviewRound.delete({ where: { id: iv.id } });
    ok(res, { deleted: true });
  });

  r.get('/jobs-stats', async (req, res) => {
    const owner = ownerId(req);
    const jobs = await prisma.jobApplication.findMany({
      where: { ownerId: owner, archivedAt: null },
      select: { status: true, events: { select: { toStatus: true } } },
    });
    // Funnel counts every application that ever reached a stage (from status history).
    const reached = (stage: string) => jobs.filter((j) => j.status === stage || j.events.some((e) => e.toStatus === stage)).length;
    const applied = jobs.filter((j) => j.status !== 'SAVED' || j.events.some((e) => e.toStatus !== 'SAVED')).length;
    const funnel = [
      { stage: 'APPLIED', count: applied },
      { stage: 'SCREENING', count: reached('SCREENING') },
      { stage: 'INTERVIEW', count: reached('INTERVIEW') },
      { stage: 'OFFER', count: reached('OFFER') },
    ];
    const byStatus = Object.fromEntries(['SAVED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN'].map((s) => [s, jobs.filter((j) => j.status === s).length]));
    const rate = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
    const progressed = new Set(['SCREENING', 'INTERVIEW', 'OFFER']);
    const responded = jobs.filter((j) => progressed.has(j.status) || j.events.some((e) => progressed.has(e.toStatus))).length;
    ok(res, {
      total: jobs.length,
      byStatus,
      funnel,
      conversion: {
        responseRate: rate(responded, applied),
        interviewRate: rate(reached('INTERVIEW'), applied),
        offerRate: rate(reached('OFFER'), applied),
      },
    });
  });

  return r;
}
