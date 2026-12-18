import { beforeEach, describe, expect, it } from 'vitest';
import { parseDsaSheet } from '@levelup/shared';
import { prisma } from '../src/db.js';
import { normalizeProblemUrl } from '../src/services/dsasheet.js';
import { createUser, login, resetDb, type Client } from './helpers.js';

const SHEET = [
  ['Pattern', 'Question', 'Link 1', 'Link 2', 'Link 3'],
  ['', '1. Pattern: Two Pointers', '', '', ''],
  ['Done', 'Pair with Target Sum (easy)', 'https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/description/'],
  ['Done', 'Rearrange 0 and 1', 'https://www.geeksforgeeks.org/problems/segregate-0s-and-1s5106/1'],
  ['', 'Remove Duplicates (easy)', 'https://leetcode.com/problems/remove-duplicates-from-sorted-list/', 'https://leetcode.com/problems/remove-duplicates-from-sorted-array/description/'],
  ['', '2. Pattern: Fast & Slow pointers'],
  ['', 'LinkedList Cycle (easy)', 'https://leetcode.com/problems/linked-list-cycle/'],
];
const problems = () => parseDsaSheet(SHEET).problems.map(({ row: _row, ...p }) => p);

describe('DSA sheet import', () => {
  let c: Client;
  beforeEach(async () => {
    await resetDb();
    await createUser();
    c = await login();
  });

  it('previews without writing, then imports in sheet order and keeps only sheet questions', async () => {
    const old = await c.post('/dsa-problems', { title: 'Old starter problem', difficulty: 'MEDIUM', patterns: [] });
    expect(old.status).toBe(201);

    const preview = await c.post('/dsa-problems/import', { problems: problems(), archiveMissing: true, apply: false });
    expect(preview.status).toBe(200);
    expect(preview.body.data).toMatchObject({ applied: false, created: 4, markedSolved: 2, archived: 1, archivedTitles: ['Old starter problem'] });
    expect(await prisma.dsaProblem.count({ where: { archivedAt: null } })).toBe(1);

    const res = await c.post('/dsa-problems/import', { problems: problems(), archiveMissing: true, apply: true });
    expect(res.body.data).toMatchObject({ applied: true, created: 4, archived: 1 });
    const list = (await c.get('/dsa-problems')).body.data as { title: string; sheetSection: string; links: string[]; status: string; difficulty: string; platform: string }[];
    expect(list.map((p) => p.title)).toEqual(['Pair with Target Sum', 'Rearrange 0 and 1', 'Remove Duplicates', 'LinkedList Cycle']);
    expect(list[0]).toMatchObject({ status: 'SOLVED', difficulty: 'EASY', sheetSection: 'Two Pointers', platform: 'LeetCode' });
    expect(list[1]).toMatchObject({ status: 'SOLVED', difficulty: 'MEDIUM', platform: 'GeeksforGeeks' });
    expect(list[2]!.links).toEqual(['https://leetcode.com/problems/remove-duplicates-from-sorted-array/description/']);
    expect(list[3]).toMatchObject({ status: 'NOT_STARTED', sheetSection: 'Fast & Slow pointers' });
    // Old problem archived, not deleted; no review flood for sheet "Done" rows.
    expect(await prisma.dsaProblem.count()).toBe(5);
    expect(await prisma.revision.count()).toBe(0);
  });

  it('re-import never loses progress, matches by link and restores archived rows', async () => {
    await c.post('/dsa-problems/import', { problems: problems(), apply: true });
    const cycle = await prisma.dsaProblem.findFirstOrThrow({ where: { title: 'LinkedList Cycle' } });
    await c.post(`/dsa-problems/${cycle.id}/attempts`, { result: 'SOLVED', notes: 'tortoise & hare' });
    await c.patch(`/dsa-problems/${cycle.id}`, { status: 'MASTERED', code: 'def f(): pass', title: 'Linked List Cycle I' });
    const pair = await prisma.dsaProblem.findFirstOrThrow({ where: { title: 'Pair with Target Sum' } });
    await c.del(`/dsa-problems/${pair.id}`);

    // Sheet still says "not done" for the cycle problem; renamed in-app, so it must match by URL.
    const again = await c.post('/dsa-problems/import', { problems: problems(), apply: true });
    expect(again.body.data).toMatchObject({ created: 0, restored: 1, archived: 0 });
    const after = await prisma.dsaProblem.findUniqueOrThrow({ where: { id: cycle.id }, include: { attempts: true, revisions: true } });
    expect(after).toMatchObject({ status: 'MASTERED', code: 'def f(): pass', title: 'Linked List Cycle I' });
    expect(after.attempts).toHaveLength(1);
    expect(after.revisions.length).toBeGreaterThan(0);
    expect((await prisma.dsaProblem.findUniqueOrThrow({ where: { id: pair.id } })).archivedAt).toBeNull();

    const third = await c.post('/dsa-problems/import', { problems: problems(), apply: true });
    expect(third.body.data).toMatchObject({ created: 0, updated: 0, unchanged: 4 });
  });

  it('archiveMissing=false keeps other problems; rejects bad payloads and other owners', async () => {
    await c.post('/dsa-problems', { title: 'Mine', difficulty: 'EASY', patterns: [] });
    const r = await c.post('/dsa-problems/import', { problems: problems(), archiveMissing: false, apply: true });
    expect(r.body.data.archived).toBe(0);
    expect(await prisma.dsaProblem.count({ where: { archivedAt: null } })).toBe(5);

    expect((await c.post('/dsa-problems/import', { problems: [], apply: true })).status).toBe(400);
    const bad = problems();
    bad[0]!.links = ['javascript:alert(1)'];
    expect((await c.post('/dsa-problems/import', { problems: bad, apply: true })).status).toBe(400);

    await createUser('other@test.local', 'Other');
    const other = await login('other@test.local');
    const o = await other.post('/dsa-problems/import', { problems: problems(), apply: true });
    expect(o.body.data).toMatchObject({ created: 4, archived: 0 });
    expect(await prisma.dsaProblem.count({ where: { archivedAt: null } })).toBe(9);
  });

  it('normalizes problem URLs', () => {
    expect(normalizeProblemUrl('https://www.LeetCode.com/problems/two-sum/description/')).toBe('leetcode.com/problems/two-sum');
    expect(normalizeProblemUrl('https://leetcode.com/problems/two-sum')).toBe('leetcode.com/problems/two-sum');
    expect(normalizeProblemUrl('nope')).toBeNull();
  });
});
