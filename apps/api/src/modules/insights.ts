/** Mission control (readiness + next actions), "what now?", mistake reviews and automatic backups. */
import { Router } from 'express';
import { z } from 'zod';
import { addDays, nextPhraseReview, PHRASE_INTERVALS, reviewPhraseSchema, startOfLocalDay, toDbDate, toLocalDate } from '@levelup/shared';
import { prisma } from '../db.js';
import { notFound, ok, param, query, body } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { mistakesDueWhere, readiness } from '../services/readiness.js';
import { autoBackupStatus, readAutoBackup, runAutoBackup } from '../services/autobackup.js';

export function insightsRoutes() {
  const r = Router();

  r.get('/readiness', async (req, res) => {
    const zone = tz(req);
    ok(res, await readiness(ownerId(req), zone, startOfLocalDay(toLocalDate(new Date(), zone), zone)));
  });

  /** One answer to "what should I do right now?" — the current or next block of today's plan, else the top action. */
  r.get('/now', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const today = toLocalDate(new Date(), zone);
    const start = startOfLocalDay(today, zone);
    const end = startOfLocalDay(addDays(today, 1), zone);
    const now = Date.now();
    const tasks = await prisma.task.findMany({
      where: { ownerId: owner, status: { in: ['TODO', 'IN_PROGRESS'] }, plannedStart: { gte: start, lt: end } },
      orderBy: { plannedStart: 'asc' },
      select: { id: true, title: true, plannedStart: true, estimatedMinutes: true, category: true, topicId: true, autoKind: true },
    });
    const endOf = (t: (typeof tasks)[number]) => t.plannedStart!.getTime() + (t.estimatedMinutes ?? 30) * 60_000;
    const current = tasks.find((t) => t.plannedStart!.getTime() <= now && endOf(t) > now);
    const next = tasks.find((t) => t.plannedStart!.getTime() > now);
    const missed = tasks.filter((t) => endOf(t) <= now).length;
    if (current) return ok(res, { mode: 'current', task: current, endsInMinutes: Math.round((endOf(current) - now) / 60_000), next: next ?? null, missed });
    if (next && next.plannedStart!.getTime() - now <= 20 * 60_000) return ok(res, { mode: 'next', task: next, startsInMinutes: Math.round((next.plannedStart!.getTime() - now) / 60_000), missed });
    const r2 = await readiness(owner, zone, start);
    ok(res, { mode: 'suggest', action: r2.actions[0] ?? null, alternatives: r2.actions.slice(1, 4), next: next ?? null, startsInMinutes: next ? Math.round((next.plannedStart!.getTime() - now) / 60_000) : null, missed, planned: tasks.length > 0 });
  });

  /* ── mistake review (spaced) ── */
  r.get('/mistakes/review', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const today = toLocalDate(new Date(), zone);
    const { scope } = query(req, z.object({ scope: z.enum(['due', 'all']).default('due') }));
    const where = scope === 'due' ? mistakesDueWhere(owner, today, startOfLocalDay(today, zone)) : { ownerId: owner, resolvedAt: null };
    const list = await prisma.mistake.findMany({
      where,
      orderBy: [{ nextReviewDate: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
      take: 200,
      include: { topic: { select: { id: true, title: true } }, dsaProblem: { select: { id: true, title: true } } },
    });
    ok(res, { total: await prisma.mistake.count({ where }), items: list });
  });

  r.post('/mistakes/:id/review', async (req, res) => {
    const owner = ownerId(req);
    const m = await prisma.mistake.findFirst({ where: { id: param(req), ownerId: owner } });
    if (!m) throw notFound('Mistake');
    const { grade } = body(req, reviewPhraseSchema);
    const last = PHRASE_INTERVALS.length - 1;
    // Fixed for good after the longest interval is recalled again.
    const graduate = grade !== 'again' && m.reviewIndex >= last;
    const next = nextPhraseReview(m.reviewCount === 0 && grade !== 'again' ? -1 : m.reviewIndex, grade);
    ok(
      res,
      await prisma.mistake.update({
        where: { id: m.id },
        data: {
          reviewIndex: next.intervalIndex,
          nextReviewDate: toDbDate(addDays(toLocalDate(new Date(), tz(req)), next.days)),
          reviewCount: { increment: 1 },
          lastReviewedAt: new Date(),
          ...(graduate ? { resolvedAt: new Date() } : {}),
        },
      }),
    );
  });

  /* ── automatic backups ── */
  r.get('/backup/auto', (req, res) => ok(res, autoBackupStatus(ownerId(req))));
  r.post('/backup/auto/run', async (req, res) => {
    const out = await runAutoBackup(true);
    ok(res, { ...autoBackupStatus(ownerId(req)), written: out.written.length });
  });
  r.get('/backup/auto/:name', (req, res) => {
    let buf: Buffer;
    try {
      buf = readAutoBackup(ownerId(req), String(req.params.name));
    } catch {
      throw notFound('Backup');
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${String(req.params.name).replace(/\.gz$/, '')}"`);
    res.send(buf);
  });

  return r;
}
