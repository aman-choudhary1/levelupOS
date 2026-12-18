import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const BACKUP_DIR = vi.hoisted(() => {
  const d = `${process.env.TEMP ?? process.env.TMPDIR ?? '/tmp'}/levelup-autobackup-test-${Date.now()}`;
  process.env.AUTO_BACKUP_DIR = d;
  process.env.AUTO_BACKUP_KEEP = '2';
  return d;
});

import { addDays, toLocalDate } from '@levelup/shared';
import { prisma } from '../src/db.js';
import { seedOwner } from '../src/services/seed.js';
import { runAutoBackup } from '../src/services/autobackup.js';
import { createUser, login, resetDb, type Client } from './helpers.js';

describe('mission control, now, mistake review, auto backup', () => {
  let c: Client;
  let owner: string;
  beforeEach(async () => {
    await resetDb();
    owner = (await createUser()).id;
    await seedOwner(owner);
    c = await login();
  });

  it('readiness returns exam + interview scores with explained parts and ranked actions', async () => {
    await prisma.revision.create({ data: { ownerId: owner, topicId: (await prisma.topic.findFirstOrThrow({ where: { subject: { roadmap: { ownerId: owner, kind: 'EXAM' } } } })).id, intervalIndex: 0, dueDate: new Date(Date.now() - 864e5) } });
    const r = await c.get('/readiness');
    expect(r.status).toBe(200);
    const d = r.body.data;
    expect(d.exam.parts.map((p: { key: string }) => p.key)).toEqual(['mastery', 'accuracy', 'coverage', 'mocks', 'consistency']);
    expect(d.exam.score).toBeGreaterThanOrEqual(0);
    expect(d.exam.estimate).toBeNull(); // no answers yet — never invent a marks estimate
    expect(d.interview.parts).toHaveLength(4);
    const keys = d.actions.map((a: { key: string }) => a.key);
    expect(keys).toContain('rev');
    // Missed plan days (if any) rank above revisions; priorities are strictly ordered.
    expect(d.actions.map((a: { priority: number }) => a.priority)).toEqual([...d.actions.map((a: { priority: number }) => a.priority)].sort((x: number, y: number) => y - x));
    expect(d.actions.length).toBeLessThanOrEqual(8);
  });

  it('now: current block, next block soon, else the top suggestion', async () => {
    const empty = (await c.get('/now')).body.data;
    expect(empty.mode).toBe('suggest');
    const t = await prisma.task.create({ data: { ownerId: owner, title: 'Deep work: DBMS', plannedStart: new Date(Date.now() - 10 * 60_000), estimatedMinutes: 50 } });
    const cur = (await c.get('/now')).body.data;
    expect(cur).toMatchObject({ mode: 'current', task: { id: t.id } });
    expect(cur.endsInMinutes).toBe(40);
    await prisma.task.update({ where: { id: t.id }, data: { status: 'DONE' } });
    const today = toLocalDate(new Date(), 'Asia/Kolkata');
    const soon = new Date(Date.now() + 10 * 60_000);
    if (toLocalDate(soon, 'Asia/Kolkata') === today) {
      await prisma.task.create({ data: { ownerId: owner, title: 'DSA block', plannedStart: soon, estimatedMinutes: 45 } });
      expect((await c.get('/now')).body.data).toMatchObject({ mode: 'next', startsInMinutes: 10 });
    }
  });

  it('mistakes come back on 1 · 3 · 7 · 15 · 30 days and graduate', async () => {
    const m = await prisma.mistake.create({ data: { ownerId: owner, source: 'EXAM', title: 'Confused 2NF with 3NF', createdAt: new Date(Date.now() - 2 * 864e5) } });
    await prisma.mistake.create({ data: { ownerId: owner, source: 'DSA', title: 'made today' } });
    const due = (await c.get('/mistakes/review')).body.data;
    expect(due.items.map((x: { id: string }) => x.id)).toEqual([m.id]);
    const today = toLocalDate(new Date(), 'Asia/Kolkata');
    const steps: [string, number][] = [
      ['good', 1],
      ['good', 3],
      ['again', 1],
      ['good', 3],
      ['easy', 15],
      ['good', 30],
    ];
    for (const [grade, days] of steps) {
      const r = await c.post(`/mistakes/${m.id}/review`, { grade });
      expect(r.body.data.nextReviewDate.slice(0, 10)).toBe(addDays(today, days));
      expect(r.body.data.resolvedAt).toBeNull();
    }
    const done = await c.post(`/mistakes/${m.id}/review`, { grade: 'good' });
    expect(done.body.data.resolvedAt).not.toBeNull();
    expect((await c.get('/mistakes/review')).body.data.total).toBe(0);
  });

  it('auto backup writes gzipped exports, keeps the newest N and only serves your own files', async () => {
    const out = await runAutoBackup();
    expect(out.written).toHaveLength(1);
    expect((await runAutoBackup()).written).toHaveLength(0); // once per day
    const short = owner.slice(0, 8);
    for (const d of ['2020-01-01', '2020-01-02']) fs.writeFileSync(path.join(BACKUP_DIR, `levelup-${short}-${d}.json.gz`), zlib.gzipSync('{}'));
    await runAutoBackup(true);
    const st = (await c.get('/backup/auto')).body.data;
    expect(st.files.map((f: { date: string }) => f.date)).toEqual([toLocalDate(new Date(), 'Asia/Kolkata'), '2020-01-02']);
    const file = await c.get(`/backup/auto/${st.files[0].name}`);
    expect(file.status).toBe(200);
    expect(JSON.parse(file.text)).toMatchObject({ app: 'levelup-os' });
    expect((await c.get('/backup/auto/levelup-deadbeef-2020-01-01.json.gz')).status).toBe(404);
    expect((await c.get('/backup/auto/..%2F..%2Fsecret.json.gz')).status).toBe(404);
    fs.rmSync(BACKUP_DIR, { recursive: true, force: true });
    expect(os.tmpdir()).toBeTruthy();
  });
});
