import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { NoteKind, createNoteSchema, searchQuerySchema, updateNoteSchema } from '@levelup/shared';
import { prisma } from '../db.js';
import { body, defined, notFound, ok, param, query } from '../lib/http.js';
import { ownerId } from '../middleware.js';

async function validateLinks(owner: string, i: { topicId?: string | null; projectId?: string | null; dsaProblemId?: string | null }) {
  if (i.topicId && !(await prisma.topic.count({ where: { id: i.topicId, subject: { roadmap: { ownerId: owner } } } }))) throw notFound('Topic');
  if (i.projectId && !(await prisma.project.count({ where: { id: i.projectId, ownerId: owner } }))) throw notFound('Project');
  if (i.dsaProblemId && !(await prisma.dsaProblem.count({ where: { id: i.dsaProblemId, ownerId: owner } }))) throw notFound('Problem');
}

const noteInclude = {
  topic: { select: { id: true, title: true } },
  project: { select: { id: true, title: true } },
  dsaProblem: { select: { id: true, title: true } },
} satisfies Prisma.NoteInclude;

export function noteRoutes() {
  const r = Router();

  r.get('/notes', async (req, res) => {
    const q = query(
      req,
      z.object({
        q: z.string().max(200).optional(),
        kind: NoteKind.optional(),
        tag: z.string().max(40).optional(),
        category: z.string().max(60).optional(),
        topicId: z.string().uuid().optional(),
        projectId: z.string().uuid().optional(),
        archived: z.enum(['true', 'false']).optional(),
      }),
    );
    const notes = await prisma.note.findMany({
      where: {
        ownerId: ownerId(req),
        archivedAt: q.archived === 'true' ? { not: null } : null,
        ...(q.kind ? { kind: q.kind } : {}),
        ...(q.tag ? { tags: { has: q.tag } } : {}),
        ...(q.category ? { category: q.category } : {}),
        ...(q.topicId ? { topicId: q.topicId } : {}),
        ...(q.projectId ? { projectId: q.projectId } : {}),
        ...(q.q
          ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { markdown: { contains: q.q, mode: 'insensitive' } }, { tags: { has: q.q } }] }
          : {}),
      },
      orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
      include: noteInclude,
      take: 500,
    });
    ok(res, notes.map((n) => ({ ...n, excerpt: n.markdown.slice(0, 240) })));
  });

  r.get('/notes/tags', async (req, res) => {
    const notes = await prisma.note.findMany({ where: { ownerId: ownerId(req), archivedAt: null }, select: { tags: true, category: true } });
    const tags = new Map<string, number>();
    const categories = new Map<string, number>();
    for (const n of notes) {
      n.tags.forEach((t) => tags.set(t, (tags.get(t) ?? 0) + 1));
      if (n.category) categories.set(n.category, (categories.get(n.category) ?? 0) + 1);
    }
    ok(res, {
      tags: [...tags.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      categories: [...categories.entries()].map(([name, count]) => ({ name, count })),
    });
  });

  r.post('/notes', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createNoteSchema);
    await validateLinks(owner, input);
    ok(
      res,
      await prisma.note.create({
        data: {
          ownerId: owner,
          title: input.title,
          markdown: input.markdown ?? '',
          kind: input.kind,
          language: input.language ?? null,
          url: input.url,
          category: input.category ?? null,
          tags: input.tags,
          pinned: input.pinned,
          topicId: input.topicId ?? null,
          projectId: input.projectId ?? null,
          dsaProblemId: input.dsaProblemId ?? null,
        },
        include: noteInclude,
      }),
      201,
    );
  });

  r.get('/notes/:id', async (req, res) => {
    const owner = ownerId(req);
    const n = await prisma.note.findFirst({ where: { id: param(req), ownerId: owner }, include: noteInclude });
    if (!n) throw notFound('Note');
    // Backlinks: other notes referencing this one with [[Title]].
    const backlinks = await prisma.note.findMany({
      where: { ownerId: owner, archivedAt: null, id: { not: n.id }, markdown: { contains: `[[${n.title}]]` } },
      select: { id: true, title: true },
      take: 50,
    });
    ok(res, { ...n, backlinks });
  });

  r.patch('/notes/:id', async (req, res) => {
    const owner = ownerId(req);
    const n = await prisma.note.findFirst({ where: { id: param(req), ownerId: owner } });
    if (!n) throw notFound('Note');
    const input = body(req, updateNoteSchema.extend({ archived: z.boolean().optional() }));
    await validateLinks(owner, input);
    const { archived, ...rest } = input;
    ok(
      res,
      await prisma.note.update({
        where: { id: n.id },
        data: defined({ ...rest, archivedAt: archived === undefined ? undefined : archived ? new Date() : null }) as Prisma.NoteUncheckedUpdateInput,
        include: noteInclude,
      }),
    );
  });

  r.delete('/notes/:id', async (req, res) => {
    const n = await prisma.note.findFirst({ where: { id: param(req), ownerId: ownerId(req) } });
    if (!n) throw notFound('Note');
    await prisma.note.delete({ where: { id: n.id } });
    ok(res, { deleted: true });
  });

  /** Resolve [[wiki links]] by title. */
  r.get('/notes-resolve', async (req, res) => {
    const { title } = query(req, z.object({ title: z.string().min(1).max(200) }));
    const n = await prisma.note.findFirst({ where: { ownerId: ownerId(req), archivedAt: null, title: { equals: title, mode: 'insensitive' } }, select: { id: true } });
    ok(res, n);
  });

  /* ───── global search ───── */
  r.get('/search', async (req, res) => {
    const owner = ownerId(req);
    const { q } = query(req, searchQuerySchema);
    const contains = { contains: q, mode: 'insensitive' as const };
    const [topics, notes, jobs, problems, tasks, projects, resources, questions, roadmaps] = await Promise.all([
      prisma.topic.findMany({
        where: { archivedAt: null, subject: { roadmap: { ownerId: owner } }, OR: [{ title: contains }, { details: contains }, { notes: contains }] },
        select: { id: true, title: true, status: true, subject: { select: { title: true, roadmap: { select: { id: true, title: true, kind: true } } } } },
        take: 10,
      }),
      prisma.note.findMany({ where: { ownerId: owner, archivedAt: null, OR: [{ title: contains }, { markdown: contains }, { tags: { has: q } }] }, select: { id: true, title: true, kind: true }, take: 10 }),
      prisma.jobApplication.findMany({ where: { ownerId: owner, archivedAt: null, OR: [{ company: contains }, { role: contains }] }, select: { id: true, company: true, role: true, status: true }, take: 10 }),
      prisma.dsaProblem.findMany({ where: { ownerId: owner, archivedAt: null, OR: [{ title: contains }, { patterns: { has: q } }] }, select: { id: true, title: true, difficulty: true, status: true }, take: 10 }),
      prisma.task.findMany({ where: { ownerId: owner, status: { not: 'CANCELLED' }, title: contains }, select: { id: true, title: true, status: true, dueDate: true }, take: 10 }),
      prisma.project.findMany({ where: { ownerId: owner, title: contains }, select: { id: true, title: true, status: true }, take: 5 }),
      prisma.resource.findMany({ where: { ownerId: owner, archivedAt: null, title: contains }, select: { id: true, title: true, url: true }, take: 5 }),
      prisma.question.findMany({ where: { ownerId: owner, archivedAt: null, stem: contains }, select: { id: true, stem: true, section: true }, take: 5 }),
      prisma.roadmap.findMany({ where: { ownerId: owner, status: { not: 'ARCHIVED' }, title: contains }, select: { id: true, title: true, kind: true }, take: 5 }),
    ]);
    ok(res, { topics, notes, jobs, problems, tasks, projects, resources, questions, roadmaps });
  });

  return r;
}
