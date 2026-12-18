/** Dedicated course sections (currently: AI Engineering from Scratch). */
import { Router } from 'express';
import { z } from 'zod';
import { body, notFound, ok } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { courseView, findCourseRoadmap, installCourse, updateCourseSettings } from '../services/course.js';

export function courseRoutes() {
  const r = Router();
  r.get('/courses/ai-from-scratch', async (req, res) => ok(res, await courseView(ownerId(req), tz(req))));
  r.post('/courses/ai-from-scratch/install', async (req, res) => {
    const out = await installCourse(ownerId(req));
    ok(res, { ...out, roadmapId: (await findCourseRoadmap(ownerId(req)))!.id });
  });
  r.patch('/courses/ai-from-scratch/settings', async (req, res) => {
    const input = body(req, z.object({ autoRevisions: z.boolean().optional(), path: z.enum(['job', 'all']).optional() }));
    const meta = await updateCourseSettings(ownerId(req), input);
    if (!meta) throw notFound('Course');
    ok(res, meta);
  });
  return r;
}
