#!/usr/bin/env node
/**
 * Local PostgreSQL without Docker, using the installed PostgreSQL binaries.
 *   npm run db:local          start (creates the cluster + databases on first run)
 *   npm run db:local -- stop  stop
 * Data lives in LOCAL_PGDATA (default D:\levelup-data\pgdata); listens on localhost:POSTGRES_PORT only.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const user = process.env.POSTGRES_USER ?? 'levelup';
const password = process.env.POSTGRES_PASSWORD ?? '';
const db = process.env.POSTGRES_DB ?? 'levelup';
const port = process.env.POSTGRES_PORT ?? '5434';
const dataDir = path.resolve(process.env.LOCAL_PGDATA ?? 'D:/levelup-data/pgdata');
const logFile = path.join(path.dirname(dataDir), 'postgres.log');

function findBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const root = 'C:/Program Files/PostgreSQL';
  if (fs.existsSync(root)) {
    const v = fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'bin', 'pg_ctl.exe'))).sort((a, b) => Number(b) - Number(a))[0];
    if (v) return path.join(root, v, 'bin');
  }
  return ''; // rely on PATH
}
const bin = findBin();
const exe = (n) => (bin ? path.join(bin, process.platform === 'win32' ? `${n}.exe` : n) : n);
const env = { ...process.env, PGPASSWORD: password };

const running = () => spawnSync(exe('pg_ctl'), ['status', '-D', dataDir], { env }).status === 0;

if (process.argv[2] === 'stop') {
  if (running()) execFileSync(exe('pg_ctl'), ['stop', '-D', dataDir, '-m', 'fast'], { stdio: 'inherit', env });
  else console.log('Local database is not running.');
  process.exit(0);
}

if (!password) {
  console.error('POSTGRES_PASSWORD is empty in .env');
  process.exit(1);
}

const firstRun = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));
if (firstRun) {
  fs.mkdirSync(dataDir, { recursive: true });
  const pwFile = path.join(os.tmpdir(), `lu-pw-${process.pid}`);
  fs.writeFileSync(pwFile, password, { mode: 0o600 });
  try {
    execFileSync(exe('initdb'), ['-D', dataDir, '-U', user, '--pwfile', pwFile, '-A', 'scram-sha-256', '-E', 'UTF8', '--locale=C'], { stdio: 'inherit' });
  } finally {
    fs.rmSync(pwFile, { force: true });
  }
  fs.appendFileSync(path.join(dataDir, 'postgresql.conf'), `\nlisten_addresses = 'localhost'\nport = ${port}\n`);
}

if (running()) {
  console.log(`Local database already running on localhost:${port}`);
} else {
  // stdio 'ignore': the postmaster inherits handles on Windows, which would keep us waiting forever.
  const r = spawnSync(exe('pg_ctl'), ['start', '-D', dataDir, '-l', logFile, '-w', '-o', `-p ${port}`], { stdio: 'ignore', env, timeout: 60_000 });
  if (!running()) {
    console.error(`Could not start the database (exit ${r.status}). See ${logFile}`);
    process.exit(1);
  }
  console.log(`Local database started on localhost:${port} (data: ${dataDir})`);
}

for (const name of [db, `${db}_test`]) {
  const exists = spawnSync(exe('psql'), ['-h', 'localhost', '-p', port, '-U', user, '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname='${name}'`], { env, encoding: 'utf8' });
  if (exists.stdout.trim() !== '1') {
    execFileSync(exe('createdb'), ['-h', 'localhost', '-p', port, '-U', user, name], { stdio: 'inherit', env });
    console.log(`Created database ${name}`);
  }
}
