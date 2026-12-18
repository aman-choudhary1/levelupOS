import { Router } from 'express';
import { z } from 'zod';
import type { DsaProblem, DsaStatus, Prisma } from '@prisma/client';
import { Difficulty, DsaStatus as DsaStatusEnum, createDsaAttemptSchema, createDsaProblemSchema, dsaSheetImportSchema, firstRevision, toDbDate, toLocalDate, updateDsaProblemSchema } from '@levelup/shared';
import { prisma, type Tx } from '../db.js';
import { body, conflict, defined, notFound, ok, param, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { importDsaSheet, platformFromUrl } from '../services/dsasheet.js';

const solved = (s: DsaStatus) => s === 'SOLVED' || s === 'MASTERED';

async function applyProblemStatus(tx: Tx, p: DsaProblem, status: DsaStatus, owner: string, zone: string) {
  const data: Prisma.DsaProblemUpdateInput = { status };
  if (solved(status) && !solved(p.status)) {
    data.solvedAt = new Date();
    const open = await tx.revision.count({ where: { dsaProblemId: p.id, completedAt: null } });
    if (!open) {
      const r = firstRevision(toLocalDate(new Date(), zone));
      await tx.revision.create({ data: { ownerId: owner, dsaProblemId: p.id, intervalIndex: r.intervalIndex, dueDate: toDbDate(r.dueDate) } });
    }
  } else if (!solved(status) && solved(p.status)) {
    data.solvedAt = null;
    await tx.revision.deleteMany({ where: { dsaProblemId: p.id, completedAt: null } });
  }
  return tx.dsaProblem.update({ where: { id: p.id }, data });
}

async function own(owner: string, id: string) {
  const p = await prisma.dsaProblem.findFirst({ where: { id, ownerId: owner } });
  if (!p) throw notFound('Problem');
  return p;
}

export function dsaRoutes() {
  const r = Router();

  r.get('/dsa-problems', async (req, res) => {
    const q = query(
      req,
      z.object({
        q: z.string().max(200).optional(),
        difficulty: Difficulty.optional(),
        status: DsaStatusEnum.optional(),
        pattern: z.string().max(60).optional(),
        topicId: z.string().uuid().optional(),
        includeArchived: z.enum(['true', 'false']).optional(),
      }),
    );
    const problems = await prisma.dsaProblem.findMany({
      where: {
        ownerId: ownerId(req),
        ...(q.includeArchived === 'true' ? {} : { archivedAt: null }),
        ...(q.difficulty ? { difficulty: q.difficulty } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.pattern ? { patterns: { has: q.pattern } } : {}),
        ...(q.topicId ? { topicId: q.topicId } : {}),
        ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { patterns: { has: q.q } }] } : {}),
      },
      orderBy: [{ sheetOrder: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      include: {
        topic: { select: { id: true, title: true } },
        attempts: { orderBy: { attemptedAt: 'desc' }, take: 1, select: { attemptedAt: true, result: true } },
        revisions: { where: { completedAt: null }, orderBy: { dueDate: 'asc' }, take: 1, select: { id: true, dueDate: true } },
        _count: { select: { attempts: true } },
      },
    });
    ok(
      res,
      problems.map(({ attempts, revisions, code: _code, ...p }) => ({
        ...p,
        hasCode: Boolean(_code),
        lastAttempt: attempts[0] ?? null,
        nextRevision: revisions[0] ?? null,
      })),
    );
  });

  r.get('/dsa-problems/stats', async (req, res) => {
    const owner = ownerId(req);
    const problems = await prisma.dsaProblem.findMany({ where: { ownerId: owner, archivedAt: null }, select: { difficulty: true, status: true, patterns: true } });
    const byDifficulty = (['EASY', 'MEDIUM', 'HARD'] as const).map((d) => {
      const list = problems.filter((p) => p.difficulty === d);
      return { difficulty: d, total: list.length, solved: list.filter((p) => solved(p.status)).length, attempted: list.filter((p) => p.status === 'ATTEMPTED').length };
    });
    const patternMap = new Map<string, { pattern: string; total: number; solved: number }>();
    for (const p of problems)
      for (const pat of p.patterns) {
        const row = patternMap.get(pat) ?? { pattern: pat, total: 0, solved: 0 };
        row.total++;
        if (solved(p.status)) row.solved++;
        patternMap.set(pat, row);
      }
    const attempts = await prisma.dsaAttempt.count({ where: { problem: { ownerId: owner } } });
    ok(res, {
      total: problems.length,
      solved: problems.filter((p) => solved(p.status)).length,
      mastered: problems.filter((p) => p.status === 'MASTERED').length,
      attempted: problems.filter((p) => p.status === 'ATTEMPTED').length,
      attempts,
      byDifficulty,
      byPattern: [...patternMap.values()].sort((a, b) => b.total - a.total),
    });
  });

  /** Preview (apply: false) or import a DSA sheet. See services/dsasheet.ts for the rules. */
  r.post('/dsa-problems/import', async (req, res) => {
    ok(res, await importDsaSheet(ownerId(req), body(req, dsaSheetImportSchema)));
  });

  r.post('/dsa-problems', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createDsaProblemSchema);
    if (input.topicId && !(await prisma.topic.count({ where: { id: input.topicId, subject: { roadmap: { ownerId: owner } } } }))) throw notFound('Topic');
    const dup = await prisma.dsaProblem.findFirst({
      where: {
        ownerId: owner,
        archivedAt: null,
        OR: [{ title: { equals: input.title, mode: 'insensitive' } }, ...(input.url ? [{ url: input.url }] : [])],
      },
    });
    if (dup) throw conflict(`"${dup.title}" is already in your problem list`);
    const created = await prisma.$transaction(async (tx) => {
      const p = await tx.dsaProblem.create({
        data: {
          ownerId: owner,
          title: input.title,
          url: input.url,
          platform: input.platform ?? platformFromUrl(input.url),
          difficulty: input.difficulty,
          patterns: input.patterns,
          links: input.links ?? [],
          topicId: input.topicId ?? null,
          status: 'NOT_STARTED',
          intuition: input.intuition ?? null,
          bruteForce: input.bruteForce ?? null,
          optimal: input.optimal ?? null,
          code: input.code ?? null,
          language: input.language ?? null,
          timeComplexity: input.timeComplexity ?? null,
          spaceComplexity: input.spaceComplexity ?? null,
          mistakes: input.mistakes ?? null,
          notes: input.notes ?? null,
        },
      });
      return input.status !== 'NOT_STARTED' ? applyProblemStatus(tx, p, input.status, owner, tz(req)) : p;
    });
    ok(res, created, 201);
  });

  r.get('/dsa-problems/:id', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    ok(
      res,
      await prisma.dsaProblem.findUniqueOrThrow({
        where: { id: p.id },
        include: {
          topic: { select: { id: true, title: true } },
          attempts: { orderBy: { attemptedAt: 'desc' } },
          revisions: { orderBy: { dueDate: 'asc' } },
          notesLinked: { where: { archivedAt: null }, select: { id: true, title: true } },
          mistakeEntries: { orderBy: { createdAt: 'desc' } },
        },
      }),
    );
  });

  r.patch('/dsa-problems/:id', async (req, res) => {
    const owner = ownerId(req);
    const p = await own(owner, param(req));
    const input = body(req, updateDsaProblemSchema.extend({ archived: z.boolean().optional() }));
    if (input.topicId && !(await prisma.topic.count({ where: { id: input.topicId, subject: { roadmap: { ownerId: owner } } } }))) throw notFound('Topic');
    const updated = await prisma.$transaction(async (tx) => {
      let cur = p;
      if (input.status && input.status !== p.status) cur = await applyProblemStatus(tx, p, input.status, owner, tz(req));
      const { status: _s, archived, ...rest } = input;
      const data = defined({ ...rest, archivedAt: archived === undefined ? undefined : archived ? new Date() : null });
      if (rest.url !== undefined && rest.platform === undefined) data.platform = platformFromUrl(rest.url);
      if (Object.keys(data).length) cur = await tx.dsaProblem.update({ where: { id: p.id }, data });
      return cur;
    });
    ok(res, updated);
  });

  r.delete('/dsa-problems/:id', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    if (req.query.hard === 'true') {
      await prisma.dsaProblem.delete({ where: { id: p.id } });
      return ok(res, { deleted: true });
    }
    ok(res, await prisma.dsaProblem.update({ where: { id: p.id }, data: { archivedAt: new Date() } }));
  });

  r.post('/dsa-problems/:id/attempts', async (req, res) => {
    const owner = ownerId(req);
    const p = await own(owner, param(req));
    const input = body(req, createDsaAttemptSchema);
    const result = await prisma.$transaction(async (tx) => {
      const attempt = await tx.dsaAttempt.create({
        data: {
          problemId: p.id,
          result: input.result,
          durationSeconds: input.durationMinutes ? input.durationMinutes * 60 : null,
          usedHint: input.usedHint,
          notes: input.notes ?? null,
        },
      });
      let problem = p;
      if (input.result === 'SOLVED' && !solved(p.status)) problem = await applyProblemStatus(tx, p, 'SOLVED', owner, tz(req));
      else if (input.result !== 'SOLVED' && p.status === 'NOT_STARTED') problem = await applyProblemStatus(tx, p, 'ATTEMPTED', owner, tz(req));
      if (input.result === 'FAILED' && input.notes) {
        await tx.mistake.create({
          data: { ownerId: owner, source: 'DSA', dsaProblemId: p.id, topicId: p.topicId, title: `${p.title}: ${input.notes.slice(0, 200)}`, note: input.notes },
        });
      }
      return { attempt, problem };
    });
    ok(res, result, 201);
  });

  r.delete('/dsa-attempts/:id', async (req, res) => {
    const a = await prisma.dsaAttempt.findFirst({ where: { id: param(req), problem: { ownerId: ownerId(req) } } });
    if (!a) throw notFound('Attempt');
    await prisma.dsaAttempt.delete({ where: { id: a.id } });
    ok(res, { deleted: true });
  });

  return r;
}
