import { Router } from 'express';
import { z } from 'zod';
import {
  RoadmapKind,
  completeRevisionSchema,
  createResourceSchema,
  createRoadmapSchema,
  createSubjectSchema,
  createTopicSchema,
  isoDate,
  rebasePlan,
  rebaseSchema,
  reorderSchema,
  toDbDate,
  updatePlanDaySchema,
  updateResourceSchema,
  updateRoadmapSchema,
  updateSubjectSchema,
  updateTopicSchema,
  dateOnly,
  addDays,
} from '@levelup/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { badRequest, body, defined, notFound, ok, param, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { dbDate, today } from '../services/common.js';
import { applyTopicStatus, completeRevision, roadmapsWithProgress, summarise } from '../services/learning.js';

const hardQuery = z.object({ hard: z.enum(['true', 'false']).optional() });

async function ownRoadmap(owner: string, id: string) {
  const r = await prisma.roadmap.findFirst({ where: { id, ownerId: owner } });
  if (!r) throw notFound('Roadmap');
  return r;
}
async function ownSubject(owner: string, id: string) {
  const s = await prisma.subject.findFirst({ where: { id, roadmap: { ownerId: owner } } });
  if (!s) throw notFound('Subject');
  return s;
}
async function ownTopic(owner: string, id: string) {
  const t = await prisma.topic.findFirst({ where: { id, subject: { roadmap: { ownerId: owner } } } });
  if (!t) throw notFound('Topic');
  return t;
}

export function learningRoutes() {
  const r = Router();

  /* ───── roadmaps ───── */
  r.get('/roadmaps', async (req, res) => {
    const q = query(req, z.object({ kind: RoadmapKind.optional(), includeArchived: z.enum(['true', 'false']).optional() }));
    ok(res, await roadmapsWithProgress(ownerId(req), { kind: q.kind, includeArchived: q.includeArchived === 'true' }));
  });

  r.post('/roadmaps', async (req, res) => {
    const input = body(req, createRoadmapSchema);
    const roadmap = await prisma.roadmap.create({
      data: {
        ownerId: ownerId(req),
        title: input.title,
        description: input.description ?? null,
        kind: input.kind,
        startDate: dbDate(input.startDate),
        targetDate: dbDate(input.targetDate),
        color: input.color ?? null,
      },
    });
    ok(res, roadmap, 201);
  });

  r.get('/roadmaps/:id', async (req, res) => {
    const owner = ownerId(req);
    const id = param(req);
    const includeArchived = req.query.includeArchived === 'true';
    const roadmap = await prisma.roadmap.findFirst({
      where: { id, ownerId: owner },
      include: {
        subjects: {
          where: includeArchived ? {} : { archivedAt: null },
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
          include: {
            topics: {
              where: includeArchived ? {} : { archivedAt: null },
              orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
              include: {
                _count: { select: { resources: true, notesLinked: true, questions: true, dsaProblems: true } },
                revisions: { where: { completedAt: null }, select: { id: true, dueDate: true }, orderBy: { dueDate: 'asc' }, take: 1 },
                prerequisites: { select: { prerequisiteId: true } },
              },
            },
          },
        },
      },
    });
    if (!roadmap) throw notFound('Roadmap');
    const minutes = await prisma.studySession.groupBy({
      by: ['topicId'],
      where: { ownerId: owner, status: 'FINISHED', topic: { subject: { roadmapId: id } } },
      _sum: { activeSeconds: true },
    });
    const minutesByTopic = new Map(minutes.map((m) => [m.topicId, Math.round((m._sum.activeSeconds ?? 0) / 60)]));
    const subjects = roadmap.subjects.map((s) => ({
      ...s,
      progress: summarise(s.topics.filter((t) => !t.archivedAt).map((t) => t.status)),
      topics: s.topics.map(({ revisions, prerequisites, ...t }) => ({
        ...t,
        nextRevision: revisions[0] ? dateOnly(revisions[0].dueDate) : null,
        prerequisiteIds: prerequisites.map((p) => p.prerequisiteId),
        studyMinutes: minutesByTopic.get(t.id) ?? 0,
      })),
    }));
    ok(res, {
      ...roadmap,
      subjects,
      progress: summarise(subjects.filter((s) => !s.archivedAt).flatMap((s) => s.topics.filter((t) => !t.archivedAt).map((t) => t.status))),
      studyMinutes: [...minutesByTopic.values()].reduce((a, b) => a + b, 0),
    });
  });

  r.patch('/roadmaps/:id', async (req, res) => {
    const owner = ownerId(req);
    const rm = await ownRoadmap(owner, param(req));
    const input = body(req, updateRoadmapSchema);
    const updated = await prisma.roadmap.update({
      where: { id: rm.id },
      data: defined({
        title: input.title,
        description: input.description,
        kind: input.kind,
        status: input.status,
        startDate: dbDate(input.startDate),
        targetDate: dbDate(input.targetDate),
        color: input.color,
        customized: true,
      }),
    });
    ok(res, updated);
  });

  r.delete('/roadmaps/:id', async (req, res) => {
    const rm = await ownRoadmap(ownerId(req), param(req));
    const { hard } = query(req, hardQuery);
    if (hard === 'true') {
      await prisma.roadmap.delete({ where: { id: rm.id } });
      return ok(res, { deleted: true });
    }
    ok(res, await prisma.roadmap.update({ where: { id: rm.id }, data: { status: 'ARCHIVED' } }));
  });

  /* ───── subjects ───── */
  r.post('/roadmaps/:id/subjects', async (req, res) => {
    const rm = await ownRoadmap(ownerId(req), param(req));
    const input = body(req, createSubjectSchema);
    const max = await prisma.subject.aggregate({ where: { roadmapId: rm.id }, _max: { order: true } });
    const subject = await prisma.subject.create({
      data: {
        roadmapId: rm.id,
        title: input.title,
        description: input.description ?? null,
        order: input.order ?? (max._max.order ?? -1) + 1,
        priority: input.priority ?? null,
        section: input.section ?? null,
        targetDate: dbDate(input.targetDate),
      },
    });
    ok(res, subject, 201);
  });

  r.post('/roadmaps/:id/subjects/reorder', async (req, res) => {
    const rm = await ownRoadmap(ownerId(req), param(req));
    const { ids } = body(req, reorderSchema);
    const count = await prisma.subject.count({ where: { id: { in: ids }, roadmapId: rm.id } });
    if (count !== ids.length) throw badRequest('Subjects must belong to this roadmap');
    await prisma.$transaction(ids.map((id, order) => prisma.subject.update({ where: { id }, data: { order } })));
    ok(res, { ok: true });
  });

  r.patch('/subjects/:id', async (req, res) => {
    const s = await ownSubject(ownerId(req), param(req));
    const input = body(req, updateSubjectSchema.extend({ archived: z.boolean().optional() }));
    const updated = await prisma.subject.update({
      where: { id: s.id },
      data: defined({
        title: input.title,
        description: input.description,
        order: input.order,
        priority: input.priority,
        section: input.section,
        targetDate: dbDate(input.targetDate),
        archivedAt: input.archived === undefined ? undefined : input.archived ? new Date() : null,
        customized: true,
      }),
    });
    ok(res, updated);
  });

  r.delete('/subjects/:id', async (req, res) => {
    const s = await ownSubject(ownerId(req), param(req));
    const { hard } = query(req, hardQuery);
    if (hard === 'true') {
      await prisma.subject.delete({ where: { id: s.id } });
      return ok(res, { deleted: true });
    }
    ok(res, await prisma.subject.update({ where: { id: s.id }, data: { archivedAt: new Date() } }));
  });

  /* ───── topics ───── */
  r.post('/subjects/:id/topics', async (req, res) => {
    const owner = ownerId(req);
    const s = await ownSubject(owner, param(req));
    const input = body(req, createTopicSchema);
    if (input.parentId) {
      const parent = await ownTopic(owner, input.parentId);
      if (parent.subjectId !== s.id) throw badRequest('Parent topic must be in the same subject');
      if (parent.parentId) throw badRequest('Subtopics can only be nested one level');
    }
    const max = await prisma.topic.aggregate({ where: { subjectId: s.id }, _max: { order: true } });
    const topic = await prisma.topic.create({
      data: {
        subjectId: s.id,
        parentId: input.parentId ?? null,
        title: input.title,
        details: input.details ?? null,
        notes: input.notes ?? null,
        order: input.order ?? (max._max.order ?? -1) + 1,
        targetDate: dbDate(input.targetDate),
        estimatedMinutes: input.estimatedMinutes ?? null,
        priority: input.priority ?? null,
        provenance: 'custom',
      },
    });
    ok(res, topic, 201);
  });

  r.post('/subjects/:id/topics/reorder', async (req, res) => {
    const s = await ownSubject(ownerId(req), param(req));
    const { ids } = body(req, reorderSchema);
    const count = await prisma.topic.count({ where: { id: { in: ids }, subjectId: s.id } });
    if (count !== ids.length) throw badRequest('Topics must belong to this subject');
    await prisma.$transaction(ids.map((id, order) => prisma.topic.update({ where: { id }, data: { order } })));
    ok(res, { ok: true });
  });

  r.get('/topics/:id', async (req, res) => {
    const owner = ownerId(req);
    const t = await ownTopic(owner, param(req));
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { id: t.id },
      include: {
        subject: { select: { id: true, title: true, section: true, roadmap: { select: { id: true, title: true, kind: true } } } },
        parent: { select: { id: true, title: true } },
        children: { where: { archivedAt: null }, orderBy: { order: 'asc' } },
        resources: { where: { archivedAt: null }, orderBy: { createdAt: 'asc' } },
        notesLinked: { where: { archivedAt: null }, select: { id: true, title: true, kind: true, updatedAt: true } },
        revisions: { orderBy: { dueDate: 'asc' } },
        prerequisites: { include: { prerequisite: { select: { id: true, title: true, status: true } } } },
        dependents: { include: { topic: { select: { id: true, title: true, status: true } } } },
        dsaProblems: { where: { archivedAt: null }, select: { id: true, title: true, difficulty: true, status: true } },
        _count: { select: { questions: true } },
      },
    });
    const minutes = await prisma.studySession.aggregate({
      where: { ownerId: owner, topicId: t.id, status: 'FINISHED' },
      _sum: { activeSeconds: true },
    });
    ok(res, { ...topic, studyMinutes: Math.round((minutes._sum.activeSeconds ?? 0) / 60) });
  });

  r.patch('/topics/:id', async (req, res) => {
    const owner = ownerId(req);
    const t = await ownTopic(owner, param(req));
    const input = body(req, updateTopicSchema.extend({ archived: z.boolean().optional() }));
    if (input.subjectId && input.subjectId !== t.subjectId) {
      const target = await ownSubject(owner, input.subjectId);
      const current = await prisma.subject.findUniqueOrThrow({ where: { id: t.subjectId } });
      if (target.roadmapId !== current.roadmapId) throw badRequest('Topics can only move within the same roadmap');
    }
    if (input.prerequisiteIds) {
      if (input.prerequisiteIds.includes(t.id)) throw badRequest('A topic cannot be its own prerequisite');
      const owned = await prisma.topic.count({ where: { id: { in: input.prerequisiteIds }, subject: { roadmap: { ownerId: owner } } } });
      if (owned !== input.prerequisiteIds.length) throw notFound('Prerequisite topic');
    }
    const updated = await prisma.$transaction(async (tx) => {
      let topic = t;
      if (input.status && input.status !== t.status) topic = await applyTopicStatus(tx, t, owner, input.status, tz(req));
      if (input.prerequisiteIds) {
        await tx.topicPrerequisite.deleteMany({ where: { topicId: t.id } });
        await tx.topicPrerequisite.createMany({ data: input.prerequisiteIds.map((p) => ({ topicId: t.id, prerequisiteId: p })) });
      }
      const data = defined({
        title: input.title,
        details: input.details,
        notes: input.notes,
        order: input.order,
        parentId: input.parentId,
        targetDate: dbDate(input.targetDate),
        estimatedMinutes: input.estimatedMinutes,
        priority: input.priority,
        confidence: input.confidence,
        subjectId: input.subjectId,
        archivedAt: input.archived === undefined ? undefined : input.archived ? new Date() : null,
      });
      if (Object.keys(data).length) {
        const metadataEdited = input.title !== undefined || input.details !== undefined || input.order !== undefined;
        topic = await tx.topic.update({ where: { id: t.id }, data: { ...data, ...(metadataEdited ? { customized: true } : {}) } });
      }
      return topic;
    });
    ok(res, updated);
  });

  r.delete('/topics/:id', async (req, res) => {
    const t = await ownTopic(ownerId(req), param(req));
    const { hard } = query(req, hardQuery);
    if (hard === 'true') {
      await prisma.topic.delete({ where: { id: t.id } });
      return ok(res, { deleted: true });
    }
    ok(res, await prisma.topic.update({ where: { id: t.id }, data: { archivedAt: new Date() } }));
  });

  /* ───── day-wise plan ───── */
  r.get('/roadmaps/:id/plan', async (req, res) => {
    const rm = await ownRoadmap(ownerId(req), param(req));
    const days = await prisma.planDay.findMany({
      where: { roadmapId: rm.id },
      orderBy: { dayNumber: 'asc' },
      include: { topics: { include: { topic: { select: { id: true, title: true, status: true, subjectId: true } } } } },
    });
    ok(
      res,
      days.map(({ topics, ...d }) => ({ ...d, topics: topics.map((t) => t.topic) })),
    );
  });

  r.post('/roadmaps/:id/plan-days', async (req, res) => {
    const rm = await ownRoadmap(ownerId(req), param(req));
    const input = body(req, z.object({ title: z.string().trim().min(1).max(200), date: isoDate, topicIds: z.array(z.string().uuid()).max(50).default([]) }));
    const max = await prisma.planDay.aggregate({ where: { roadmapId: rm.id }, _max: { dayNumber: true } });
    const day = await prisma.planDay.create({
      data: {
        roadmapId: rm.id,
        dayNumber: (max._max.dayNumber ?? 0) + 1,
        date: toDbDate(input.date),
        title: input.title,
        topics: { create: input.topicIds.map((topicId) => ({ topicId })) },
      },
    });
    ok(res, day, 201);
  });

  r.patch('/plan-days/:id', async (req, res) => {
    const day = await prisma.planDay.findFirst({ where: { id: param(req), roadmap: { ownerId: ownerId(req) } } });
    if (!day) throw notFound('Plan day');
    const input = body(req, updatePlanDaySchema);
    ok(
      res,
      await prisma.planDay.update({
        where: { id: day.id },
        data: defined({
          status: input.status,
          completedAt: input.status === undefined ? undefined : input.status === 'DONE' ? new Date() : null,
          title: input.title,
          date: input.date ? toDbDate(input.date) : undefined,
          notes: input.notes,
          // Your own wording is never replaced by a seed/plan upgrade.
          customized: input.title !== undefined || input.notes !== undefined ? true : undefined,
        }),
      }),
    );
  });

  r.delete('/plan-days/:id', async (req, res) => {
    const day = await prisma.planDay.findFirst({ where: { id: param(req), roadmap: { ownerId: ownerId(req) } } });
    if (!day) throw notFound('Plan day');
    await prisma.planDay.delete({ where: { id: day.id } });
    ok(res, { deleted: true });
  });

  /** Rebase remaining (pending) plan days. `apply: false` returns a preview only. */
  r.post('/roadmaps/:id/rebase', async (req, res) => {
    const rm = await ownRoadmap(ownerId(req), param(req));
    const { startDate, apply } = body(req, rebaseSchema);
    const days = await prisma.planDay.findMany({ where: { roadmapId: rm.id }, orderBy: { dayNumber: 'asc' } });
    const changes = rebasePlan(
      days.map((d) => ({ id: d.id, dayNumber: d.dayNumber, date: dateOnly(d.date)!, status: d.status })),
      startDate,
    );
    if (apply && changes.length) {
      await prisma.$transaction([
        ...changes.map((c) => prisma.planDay.update({ where: { id: c.id }, data: { date: toDbDate(c.to) } })),
        prisma.roadmap.update({
          where: { id: rm.id },
          data: { targetDate: toDbDate(changes[changes.length - 1].to), customized: true },
        }),
      ]);
    }
    ok(res, { applied: apply, changes, newEndDate: changes.length ? changes[changes.length - 1].to : null });
  });

  /* ───── resources ───── */
  r.get('/resources', async (req, res) => {
    const q = query(
      req,
      z.object({
        topicId: z.string().uuid().optional(),
        roadmapId: z.string().uuid().optional(),
        category: z.string().max(60).optional(),
        q: z.string().max(200).optional(),
      }),
    );
    const where: Prisma.ResourceWhereInput = {
      ownerId: ownerId(req),
      archivedAt: null,
      ...(q.topicId ? { topicId: q.topicId } : {}),
      ...(q.roadmapId ? { OR: [{ roadmapId: q.roadmapId }, { topic: { subject: { roadmapId: q.roadmapId } } }] } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    ok(
      res,
      await prisma.resource.findMany({
        where,
        orderBy: [{ completed: 'asc' }, { createdAt: 'desc' }],
        include: { topic: { select: { id: true, title: true } }, roadmap: { select: { id: true, title: true } } },
        take: 500,
      }),
    );
  });

  r.post('/resources', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createResourceSchema);
    if (input.topicId) await ownTopic(owner, input.topicId);
    if (input.roadmapId) await ownRoadmap(owner, input.roadmapId);
    if (input.url) {
      const dup = await prisma.resource.findFirst({
        where: { ownerId: owner, url: input.url, topicId: input.topicId ?? null, archivedAt: null },
      });
      if (dup) return ok(res, dup, 200);
    }
    ok(
      res,
      await prisma.resource.create({
        data: {
          ownerId: owner,
          title: input.title,
          url: input.url,
          type: input.type,
          category: input.category ?? null,
          topicId: input.topicId ?? null,
          roadmapId: input.roadmapId ?? null,
          notes: input.notes ?? null,
          tags: input.tags,
        },
      }),
      201,
    );
  });

  r.patch('/resources/:id', async (req, res) => {
    const owner = ownerId(req);
    const existing = await prisma.resource.findFirst({ where: { id: param(req), ownerId: owner } });
    if (!existing) throw notFound('Resource');
    const input = body(req, updateResourceSchema);
    if (input.topicId) await ownTopic(owner, input.topicId);
    if (input.roadmapId) await ownRoadmap(owner, input.roadmapId);
    ok(res, await prisma.resource.update({ where: { id: existing.id }, data: defined({ ...input }) }));
  });

  r.delete('/resources/:id', async (req, res) => {
    const existing = await prisma.resource.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!existing) throw notFound('Resource');
    await prisma.resource.delete({ where: { id: existing.id } });
    ok(res, { deleted: true });
  });

  /* ───── revisions ───── */
  r.get('/revisions', async (req, res) => {
    const owner = ownerId(req);
    const q = query(req, z.object({ dueBefore: isoDate.optional(), status: z.enum(['open', 'done']).default('open') }));
    const dueBefore = q.dueBefore ?? addDays(today(tz(req)), 7);
    const revisions = await prisma.revision.findMany({
      where: {
        ownerId: owner,
        ...(q.status === 'open' ? { completedAt: null, dueDate: { lte: toDbDate(dueBefore) } } : { completedAt: { not: null } }),
        OR: [{ topic: { archivedAt: null } }, { dsaProblem: { archivedAt: null } }],
      },
      orderBy: q.status === 'open' ? { dueDate: 'asc' } : { completedAt: 'desc' },
      take: 300,
      include: {
        topic: { select: { id: true, title: true, subject: { select: { title: true, roadmap: { select: { id: true, title: true, kind: true } } } } } },
        dsaProblem: { select: { id: true, title: true, difficulty: true, url: true } },
      },
    });
    ok(res, revisions);
  });

  r.post('/revisions/:id/complete', async (req, res) => {
    const { rating } = body(req, completeRevisionSchema);
    ok(res, await completeRevision(ownerId(req), param(req), rating, tz(req)));
  });

  r.post('/revisions/:id/snooze', async (req, res) => {
    const rev = await prisma.revision.findFirst({ where: { id: param(req), ownerId: ownerId(req), completedAt: null } });
    if (!rev) throw notFound('Revision');
    const { days } = body(req, z.object({ days: z.number().int().min(1).max(30).default(1) }));
    ok(res, await prisma.revision.update({ where: { id: rev.id }, data: { dueDate: toDbDate(addDays(today(tz(req)), days)) } }));
  });

  return r;
}
