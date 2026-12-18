import { Router } from 'express';
import { createMilestoneSchema, createProjectSchema, percent, updateMilestoneSchema, updateProjectSchema } from '@levelup/shared';
import { prisma } from '../db.js';
import { body, defined, notFound, ok, param } from '../lib/http.js';
import { ownerId } from '../middleware.js';
import { dbDate } from '../services/common.js';

async function own(owner: string, id: string) {
  const p = await prisma.project.findFirst({ where: { id, ownerId: owner } });
  if (!p) throw notFound('Project');
  return p;
}

/** Completion is derived from milestones; with no milestones, from tasks. */
function progress(milestones: { status: string }[], tasks: { status: string }[]) {
  if (milestones.length) return percent(milestones.filter((m) => m.status === 'DONE').length, milestones.length);
  const active = tasks.filter((t) => t.status !== 'CANCELLED');
  return percent(active.filter((t) => t.status === 'DONE').length, active.length);
}

export function projectRoutes() {
  const r = Router();

  r.get('/projects', async (req, res) => {
    const projects = await prisma.project.findMany({
      where: { ownerId: ownerId(req), ...(req.query.includeArchived === 'true' ? {} : { status: { not: 'ARCHIVED' } }) },
      orderBy: [{ updatedAt: 'desc' }],
      include: {
        milestones: { select: { status: true, dueDate: true, title: true }, orderBy: { order: 'asc' } },
        tasks: { select: { status: true } },
      },
    });
    ok(
      res,
      projects.map(({ milestones, tasks, ...p }) => ({
        ...p,
        progress: progress(milestones, tasks),
        milestoneCount: milestones.length,
        milestonesDone: milestones.filter((m) => m.status === 'DONE').length,
        nextMilestone: milestones.find((m) => m.status === 'OPEN') ?? null,
        openTasks: tasks.filter((t) => t.status !== 'DONE' && t.status !== 'CANCELLED').length,
      })),
    );
  });

  r.post('/projects', async (req, res) => {
    const input = body(req, createProjectSchema);
    ok(
      res,
      await prisma.project.create({
        data: {
          ownerId: ownerId(req),
          title: input.title,
          description: input.description ?? null,
          status: input.status,
          repoUrl: input.repoUrl,
          deploymentUrl: input.deploymentUrl,
          notes: input.notes ?? null,
          techStack: input.techStack,
          startDate: dbDate(input.startDate),
          targetDate: dbDate(input.targetDate),
        },
      }),
      201,
    );
  });

  r.get('/projects/:id', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    const full = await prisma.project.findUniqueOrThrow({
      where: { id: p.id },
      include: {
        milestones: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
        tasks: { where: { status: { not: 'CANCELLED' } }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
        notesLinked: { where: { archivedAt: null }, select: { id: true, title: true, updatedAt: true } },
      },
    });
    ok(res, { ...full, progress: progress(full.milestones, full.tasks) });
  });

  r.patch('/projects/:id', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    const input = body(req, updateProjectSchema);
    ok(
      res,
      await prisma.project.update({
        where: { id: p.id },
        data: defined({ ...input, startDate: dbDate(input.startDate), targetDate: dbDate(input.targetDate) }),
      }),
    );
  });

  r.delete('/projects/:id', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    if (req.query.hard === 'true') {
      await prisma.project.delete({ where: { id: p.id } });
      return ok(res, { deleted: true });
    }
    ok(res, await prisma.project.update({ where: { id: p.id }, data: { status: 'ARCHIVED' } }));
  });

  r.post('/projects/:id/milestones', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    const input = body(req, createMilestoneSchema);
    const max = await prisma.milestone.aggregate({ where: { projectId: p.id }, _max: { order: true } });
    ok(
      res,
      await prisma.milestone.create({
        data: { projectId: p.id, title: input.title, description: input.description ?? null, dueDate: dbDate(input.dueDate), order: (max._max.order ?? -1) + 1 },
      }),
      201,
    );
  });

  r.patch('/milestones/:id', async (req, res) => {
    const m = await prisma.milestone.findFirst({ where: { id: param(req), project: { ownerId: ownerId(req) } } });
    if (!m) throw notFound('Milestone');
    const input = body(req, updateMilestoneSchema);
    ok(
      res,
      await prisma.milestone.update({
        where: { id: m.id },
        data: defined({
          ...input,
          dueDate: dbDate(input.dueDate),
          completedAt: input.status === undefined ? undefined : input.status === 'DONE' ? new Date() : null,
        }),
      }),
    );
  });

  r.delete('/milestones/:id', async (req, res) => {
    const m = await prisma.milestone.findFirst({ where: { id: param(req), project: { ownerId: ownerId(req) } } });
    if (!m) throw notFound('Milestone');
    await prisma.milestone.delete({ where: { id: m.id } });
    ok(res, { deleted: true });
  });

  return r;
}
