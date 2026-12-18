import { Router } from 'express';
import { z } from 'zod';
import { Prisma, type StudySession } from '@prisma/client';
import { finishSessionSchema, isoDate, localRange, manualSessionSchema, startSessionSchema } from '@levelup/shared';
import { prisma } from '../db.js';
import { body, conflict, notFound, ok, param, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';

const MAX_SESSION_SECONDS = 16 * 3600;

/** Seconds of focus including the currently running segment. */
export function elapsedSeconds(s: Pick<StudySession, 'status' | 'activeSeconds' | 'lastResumedAt'>, now = new Date()): number {
  const running = s.status === 'ACTIVE' && s.lastResumedAt ? Math.max(0, Math.floor((now.getTime() - s.lastResumedAt.getTime()) / 1000)) : 0;
  return Math.min(MAX_SESSION_SECONDS, s.activeSeconds + running);
}

const withElapsed = (s: StudySession) => ({ ...s, elapsedSeconds: elapsedSeconds(s) });

async function ownSession(owner: string, id: string) {
  const s = await prisma.studySession.findFirst({ where: { id, ownerId: owner } });
  if (!s) throw notFound('Session');
  return s;
}

async function validateLinks(owner: string, input: { topicId?: string | null; taskId?: string | null; dsaProblemId?: string | null }) {
  if (input.topicId && !(await prisma.topic.count({ where: { id: input.topicId, subject: { roadmap: { ownerId: owner } } } }))) throw notFound('Topic');
  if (input.taskId && !(await prisma.task.count({ where: { id: input.taskId, ownerId: owner } }))) throw notFound('Task');
  if (input.dsaProblemId && !(await prisma.dsaProblem.count({ where: { id: input.dsaProblemId, ownerId: owner } }))) throw notFound('Problem');
}

const include = {
  topic: { select: { id: true, title: true } },
  task: { select: { id: true, title: true } },
  dsaProblem: { select: { id: true, title: true } },
} satisfies Prisma.StudySessionInclude;

export function sessionRoutes() {
  const r = Router();

  r.get('/study-sessions/active', async (req, res) => {
    const s = await prisma.studySession.findFirst({
      where: { ownerId: ownerId(req), status: { in: ['ACTIVE', 'PAUSED'] } },
      include,
    });
    ok(res, s ? withElapsed(s) : null);
  });

  r.get('/study-sessions', async (req, res) => {
    const q = query(req, z.object({ from: isoDate, to: isoDate }));
    const { start, end } = localRange(q.from, q.to, tz(req));
    const sessions = await prisma.studySession.findMany({
      where: { ownerId: ownerId(req), startedAt: { gte: start, lt: end } },
      orderBy: { startedAt: 'desc' },
      include,
      take: 1000,
    });
    ok(res, sessions.map(withElapsed));
  });

  r.post('/study-sessions/start', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, startSessionSchema);
    await validateLinks(owner, input);
    const open = await prisma.studySession.findFirst({ where: { ownerId: owner, status: { in: ['ACTIVE', 'PAUSED'] } } });
    if (open) throw conflict('A focus session is already running. Finish it before starting another.');
    const now = new Date();
    try {
      const s = await prisma.studySession.create({
        data: {
          ownerId: owner,
          kind: input.kind,
          category: input.category,
          label: input.label ?? null,
          topicId: input.topicId ?? null,
          taskId: input.taskId ?? null,
          dsaProblemId: input.dsaProblemId ?? null,
          plannedSeconds: input.plannedMinutes ? input.plannedMinutes * 60 : null,
          startedAt: now,
          lastResumedAt: now,
          status: 'ACTIVE',
        },
        include,
      });
      // First focus on a not-started topic marks it as "learning".
      if (s.topicId) {
        await prisma.topic.updateMany({
          where: { id: s.topicId, status: 'NOT_STARTED' },
          data: { status: 'LEARNING', startedAt: now },
        });
      }
      ok(res, withElapsed(s), 201);
    } catch (e) {
      // Partial unique index guards concurrent starts.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict('A focus session is already running.');
      throw e;
    }
  });

  r.post('/study-sessions/:id/pause', async (req, res) => {
    const s = await ownSession(ownerId(req), param(req));
    if (s.status !== 'ACTIVE') return ok(res, withElapsed(s));
    const updated = await prisma.studySession.update({
      where: { id: s.id },
      data: { status: 'PAUSED', activeSeconds: elapsedSeconds(s), lastResumedAt: null },
      include,
    });
    ok(res, withElapsed(updated));
  });

  r.post('/study-sessions/:id/resume', async (req, res) => {
    const s = await ownSession(ownerId(req), param(req));
    if (s.status !== 'PAUSED') return ok(res, withElapsed(s));
    const updated = await prisma.studySession.update({
      where: { id: s.id },
      data: { status: 'ACTIVE', lastResumedAt: new Date() },
      include,
    });
    ok(res, withElapsed(updated));
  });

  /** Idempotent: finishing a finished session returns it unchanged (no double counting). */
  r.post('/study-sessions/:id/finish', async (req, res) => {
    const s = await ownSession(ownerId(req), param(req));
    const { notes } = body(req, finishSessionSchema);
    if (s.status === 'FINISHED') return ok(res, withElapsed(s));
    const updated = await prisma.studySession.update({
      where: { id: s.id },
      data: { status: 'FINISHED', activeSeconds: elapsedSeconds(s), lastResumedAt: null, endedAt: new Date(), notes: notes ?? s.notes },
      include,
    });
    ok(res, withElapsed(updated));
  });

  r.post('/study-sessions/manual', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, manualSessionSchema);
    await validateLinks(owner, input);
    const startedAt = new Date(input.startedAt);
    const endedAt = new Date(startedAt.getTime() + input.minutes * 60_000);
    if (endedAt > new Date(Date.now() + 60_000)) throw conflict('A manual log cannot end in the future');
    const overlap = await prisma.studySession.findFirst({
      where: { ownerId: owner, status: 'FINISHED', startedAt: { lt: endedAt }, endedAt: { gt: startedAt } },
    });
    if (overlap) throw conflict('This time overlaps an existing session. Adjust the start time or duration.');
    const s = await prisma.studySession.create({
      data: {
        ownerId: owner,
        kind: 'MANUAL',
        status: 'FINISHED',
        category: input.category,
        label: input.label ?? null,
        topicId: input.topicId ?? null,
        taskId: input.taskId ?? null,
        dsaProblemId: input.dsaProblemId ?? null,
        startedAt,
        endedAt,
        activeSeconds: input.minutes * 60,
        notes: input.notes ?? null,
      },
      include,
    });
    ok(res, withElapsed(s), 201);
  });

  r.delete('/study-sessions/:id', async (req, res) => {
    const s = await ownSession(ownerId(req), param(req));
    await prisma.studySession.delete({ where: { id: s.id } });
    ok(res, { deleted: true });
  });

  return r;
}
