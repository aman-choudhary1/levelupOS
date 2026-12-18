import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { AppError, body, ok, parse, query } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { today } from '../services/common.js';
import { CSV_EXPORTS, TABLES, backupSchema, exportOwner, previewBackup, restoreBackup, toCsv } from '../services/backup.js';
import { seedOwner } from '../services/seed.js';

export function backupRoutes() {
  const r = Router();

  r.get('/backup/export', async (req, res) => {
    const data = await exportOwner(ownerId(req));
    res.setHeader('Content-Disposition', `attachment; filename="levelup-backup-${today(tz(req))}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    res.json(data);
  });

  r.get('/backup/export.csv', async (req, res) => {
    const { entity } = query(req, z.object({ entity: z.enum(Object.keys(CSV_EXPORTS) as [string, ...string[]]) }));
    const def = CSV_EXPORTS[entity];
    const table = TABLES.find((t) => t.name === def.table)!;
    const rows = await table.read(prisma, ownerId(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="levelup-${entity}-${today(tz(req))}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send('﻿' + toCsv(rows, def.columns));
  });

  /** Validate a backup and either preview it or restore it transactionally. */
  r.post('/backup/import', async (req, res) => {
    const input = body(req, z.object({ preview: z.boolean().default(true), confirm: z.literal('REPLACE').optional(), backup: z.unknown() }));
    const backup = parse(backupSchema, input.backup);
    const summary = previewBackup(backup);
    if (input.preview) return ok(res, { preview: true, ...summary });
    if (input.confirm !== 'REPLACE') throw new AppError(400, 'CONFIRMATION_REQUIRED', 'Type REPLACE to confirm restoring this backup');
    try {
      await restoreBackup(ownerId(req), backup);
    } catch (e) {
      const msg = e instanceof Error ? e.message.split('\n').slice(-1)[0] : 'unknown error';
      throw new AppError(422, 'RESTORE_FAILED', `Restore failed and nothing was changed: ${msg.slice(0, 300)}`);
    }
    ok(res, { preview: false, restored: true, ...summary });
  });

  /** Re-run starter content import (idempotent; never resets progress). */
  r.post('/backup/reseed', async (req, res) => {
    ok(res, await seedOwner(ownerId(req)));
  });

  return r;
}
