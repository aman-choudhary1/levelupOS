#!/usr/bin/env node
/**
 * Restore a pg_dump backup into the docker compose `db` service.
 * DESTRUCTIVE: replaces the current database contents.
 *   npm run restore -- backups/levelup-20261207-101500.dump --yes
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Usage: npm run restore -- backups/<file>.dump --yes');
  process.exit(1);
}
if (!process.argv.includes('--yes')) {
  console.error('This replaces ALL data in the database. Stop the app first, take a fresh backup, then re-run with --yes.');
  process.exit(1);
}
const user = process.env.POSTGRES_USER ?? 'levelup';
const db = process.env.POSTGRES_DB ?? 'levelup';
const p = spawn('docker', ['compose', 'exec', '-T', 'db', 'pg_restore', '-U', user, '-d', db, '--clean', '--if-exists', '--no-owner', '--single-transaction'], { stdio: ['pipe', 'inherit', 'inherit'] });
fs.createReadStream(file).pipe(p.stdin);
p.on('close', (code) => {
  if (code !== 0) {
    console.error(`Restore failed (exit ${code}); the single transaction was rolled back.`);
    process.exit(code ?? 1);
  }
  console.log('Restore complete. Start the app again.');
});
