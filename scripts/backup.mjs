#!/usr/bin/env node
/**
 * Full PostgreSQL backup via the docker compose `db` service.
 * Writes backups/levelup-YYYYMMDD-HHMMSS.dump (pg_dump custom format).
 *   npm run backup
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const user = process.env.POSTGRES_USER ?? 'levelup';
const db = process.env.POSTGRES_DB ?? 'levelup';
fs.mkdirSync('backups', { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const file = path.join('backups', `levelup-${stamp}.dump`);
const out = fs.createWriteStream(file, { mode: 0o600 });
const p = spawn('docker', ['compose', 'exec', '-T', 'db', 'pg_dump', '-U', user, '-d', db, '-Fc', '--no-owner'], { stdio: ['ignore', 'pipe', 'inherit'] });
p.stdout.pipe(out);
p.on('close', (code) => {
  out.close();
  if (code !== 0) {
    fs.rmSync(file, { force: true });
    console.error(`Backup failed (exit ${code}). Is the db container running? (npm run db:up)`);
    process.exit(code ?? 1);
  }
  console.log(`Backup written to ${file} (${(fs.statSync(file).size / 1024).toFixed(1)} KB). Keep it private.`);
});
