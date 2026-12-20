/** Dedicated course sections (currently: AI Engineering from Scratch). */
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { body, param, notFound, ok } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { readLesson, ownedLesson, courseView, findCourseRoadmap, installCourse, updateCourseSettings } from '../services/course.js';

export function courseRoutes() {
  const r = Router();
  r.get('/courses/ai-from-scratch', async (req, res) => ok(res, await courseView(ownerId(req), tz(req))));
  r.post('/courses/ai-from-scratch/install', async (req, res) => {
    const out = await installCourse(ownerId(req));
    ok(res, { ...out, roadmapId: (await findCourseRoadmap(ownerId(req)))!.id });
  });
  r.patch('/courses/ai-from-scratch/settings', async (req, res) => {
    const input = body(req, z.object({ autoRevisions: z.boolean().optional(), path: z.enum(['deep', 'developer', 'job', 'all']).optional() }));
    const meta = await updateCourseSettings(ownerId(req), input);
    if (!meta) throw notFound('Course');
    ok(res, meta);
  });
  r.get('/courses/ai-from-scratch/lesson/:id', async (req, res) => {
    const lesson = await readLesson(ownerId(req), param(req));
    if (!lesson) throw notFound('Lesson');
    ok(res, lesson);
  });
  r.post('/courses/ai-from-scratch/project/:id', async (req, res) => {
    const owner = ownerId(req),
      topicId = param(req);
    const lesson = await ownedLesson(owner, topicId);
    if (!lesson) throw notFound('Lesson');
    const { title, brief } = body(req, z.object({ title: z.string().trim().min(1).max(200), brief: z.string().max(2000) }));
    const id = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Topic" WHERE id = ${topicId}::uuid FOR UPDATE`;
      const existing = await tx.note.findFirst({
        where: { ownerId: owner, topicId, category: 'AI studio', tags: { has: 'portfolio' }, archivedAt: null, projectId: { not: null } },
      });
      if (existing?.projectId) return existing.projectId;
      const project = await tx.project.create({
        data: {
          ownerId: owner,
          title,
          description: brief,
          milestones: {
            create: [
              'Define user story, baseline and acceptance tests',
              'Implement the smallest working model or pipeline',
              'Connect a typed API and a usable interface',
              'Evaluate failure cases, latency and cost',
              'Publish a demo and write the architecture story',
            ].map((title, order) => ({ title, order })),
          },
        },
      });
      await tx.note.create({
        data: { ownerId: owner, topicId, category: 'AI studio', projectId: project.id, title, markdown: brief, tags: ['portfolio'] },
      });
      return project.id;
    });
    ok(res, { id });
  });
  return r;
}
