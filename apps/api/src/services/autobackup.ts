/**
 * Automatic daily backups: once per day (checked hourly while the API runs) every owner's data is
 * exported as gzipped JSON — the same format as Settings → Export, so it can be restored there.
 * Only the newest AUTO_BACKUP_KEEP files per owner are kept. Nothing leaves this computer.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { toLocalDate } from '@levelup/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { exportOwner } from './backup.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const autoBackupDir = () => path.resolve(env.AUTO_BACKUP_DIR || path.resolve(here, '../../../../backups/auto'));
const fileRe = /^levelup-(?<owner>[0-9a-f]{8})-(?<date>\d{4}-\d{2}-\d{2})\.json\.gz$/;

export interface AutoBackupStatus {
  enabled: boolean;
  dir: string;
  keep: number;
  files: { name: string; date: string; bytes: number }[];
  lastRunAt: string | null;
  lastError: string | null;
}
let lastRunAt: Date | null = null;
let lastError: string | null = null;
let running = false;

function listFiles(dir: string, ownerShort?: string) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((name) => ({ name, m: fileRe.exec(name) }))
    .filter((x) => x.m && (!ownerShort || x.m.groups!.owner === ownerShort))
    .map((x) => ({ name: x.name, date: x.m!.groups!.date!, bytes: fs.statSync(path.join(dir, x.name)).size }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Back up every owner whose backup for today is missing. `force` writes again even if today's exists. */
export async function runAutoBackup(force = false): Promise<{ written: string[] }> {
  if (running) return { written: [] };
  running = true;
  const written: string[] = [];
  try {
    const dir = autoBackupDir();
    fs.mkdirSync(dir, { recursive: true });
    const users = await prisma.user.findMany({ select: { id: true, timezone: true } });
    for (const u of users) {
      const short = u.id.slice(0, 8);
      const date = toLocalDate(new Date(), u.timezone);
      const name = `levelup-${short}-${date}.json.gz`;
      const file = path.join(dir, name);
      if (!force && fs.existsSync(file)) continue;
      const data = await exportOwner(u.id);
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, zlib.gzipSync(JSON.stringify(data)));
      fs.renameSync(tmp, file);
      written.push(name);
      for (const old of listFiles(dir, short).slice(env.AUTO_BACKUP_KEEP)) fs.rmSync(path.join(dir, old.name), { force: true });
    }
    lastError = null;
  } catch (e) {
    lastError = e instanceof Error ? e.message : String(e);
    console.error('[levelup] automatic backup failed:', lastError);
  } finally {
    lastRunAt = new Date();
    running = false;
  }
  return { written };
}

export function autoBackupStatus(ownerId: string): AutoBackupStatus {
  const dir = autoBackupDir();
  return { enabled: env.AUTO_BACKUP, dir, keep: env.AUTO_BACKUP_KEEP, files: listFiles(dir, ownerId.slice(0, 8)), lastRunAt: lastRunAt?.toISOString() ?? null, lastError };
}

export function readAutoBackup(ownerId: string, name: string): Buffer {
  const m = fileRe.exec(name);
  if (!m || m.groups!.owner !== ownerId.slice(0, 8)) throw new Error('Not your backup');
  return zlib.gunzipSync(fs.readFileSync(path.join(autoBackupDir(), name)));
}

/** Start the hourly check (first run 30 s after start). */
export function startAutoBackup() {
  if (!env.AUTO_BACKUP || env.NODE_ENV === 'test') return;
  const tick = () => void runAutoBackup();
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 3600_000).unref();
  console.log(`[levelup] automatic daily backups → ${autoBackupDir()}`);
}
