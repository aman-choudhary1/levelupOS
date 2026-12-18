import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, toLocalDate } from '@levelup/shared';
import { prisma } from '../src/db.js';
import { DATA_DIR, seedOwner } from '../src/services/seed.js';
import { createUser, login, resetDb } from './helpers.js';

const todayIST = () => toLocalDate(new Date(), 'Asia/Kolkata');

async function counts(ownerId: string) {
  return {
    roadmaps: await prisma.roadmap.count({ where: { ownerId } }),
    subjects: await prisma.subject.count({ where: { roadmap: { ownerId } } }),
    topics: await prisma.topic.count({ where: { subject: { roadmap: { ownerId } } } }),
    planDays: await prisma.planDay.count({ where: { roadmap: { ownerId } } }),
    problems: await prisma.dsaProblem.count({ where: { ownerId } }),
    questions: await prisma.question.count({ where: { ownerId } }),
    resources: await prisma.resource.count({ where: { ownerId } }),
    checklistItems: await prisma.checklistItem.count({ where: { checklist: { ownerId } } }),
  };
}

describe('seed idempotency', () => {
  beforeEach(resetDb);

  it('seeding twice creates no duplicates and preserves progress and edits', async () => {
    const u = await createUser();
    const first = await seedOwner(u.id);
    expect(first.roadmaps).toBe(4);
    expect(first.planDays).toBe(60);
    const c1 = await counts(u.id);
    expect(c1.topics).toBeGreaterThan(100);

    // user activity
    const c = await login();
    const topic = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-01-topic-01' } });
    await c.patch(`/topics/${topic.id}`, { status: 'COMPLETED', notes: 'my notes', title: 'Complexity (my title)' });
    const day = await prisma.planDay.findFirstOrThrow({ where: { seedKey: 'day-1' } });
    await c.patch(`/plan-days/${day.id}`, { status: 'DONE' });

    const second = await seedOwner(u.id);
    expect(Object.values(second).every((n) => n === 0)).toBe(true);
    expect(await counts(u.id)).toEqual(c1);
    const after = await prisma.topic.findUniqueOrThrow({ where: { id: topic.id } });
    expect(after.status).toBe('COMPLETED');
    expect(after.notes).toBe('my notes');
    expect(after.title).toBe('Complexity (my title)');
    expect((await prisma.planDay.findUniqueOrThrow({ where: { id: day.id } })).status).toBe('DONE');
  });

  it('links AI roadmap topics to verified lesson pages, once', async () => {
    const u = await createUser();
    await seedOwner(u.id);
    const attention = await prisma.topic.findFirstOrThrow({ where: { title: 'Attention', subject: { roadmap: { ownerId: u.id, kind: 'AI' } } }, include: { resources: true } });
    expect(attention.resources.map((r) => r.url)).toContain('https://aiengineeringfromscratch.com/learn/transformers-deep-dive/self-attention-from-scratch');
    const before = await prisma.resource.count({ where: { ownerId: u.id, tags: { has: 'lesson' } } });
    expect(before).toBeGreaterThan(60);
    await seedOwner(u.id);
    expect(await prisma.resource.count({ where: { ownerId: u.id, tags: { has: 'lesson' } } })).toBe(before);
  });

  it('rejects malformed seed files without writing anything', async () => {
    const u = await createUser();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lu-seed-'));
    for (const f of fs.readdirSync(DATA_DIR)) fs.copyFileSync(path.join(DATA_DIR, f), path.join(dir, f));
    fs.writeFileSync(path.join(dir, 'dsa-problems.json'), JSON.stringify([{ key: 'x', title: 'bad', url: 'not-a-url', difficulty: 'EASY', patterns: [] }]));
    await expect(seedOwner(u.id, dir)).rejects.toThrow(/malformed/);
    expect(await prisma.roadmap.count()).toBe(0);
  });

  it('labels provisional syllabus provenance and keeps starter questions as drafts', async () => {
    const u = await createUser();
    await seedOwner(u.id);
    const exam = await prisma.roadmap.findFirstOrThrow({ where: { seedKey: 'cspdcl-programmer' } });
    expect((exam.meta as { officialSyllabusVerified: boolean }).officialSyllabusVerified).toBe(false);
    expect(await prisma.topic.count({ where: { provenance: { startsWith: 'recommended' } } })).toBeGreaterThan(0);
    expect(await prisma.question.count({ where: { reviewStatus: 'REVIEWED' } })).toBe(0);
  });
});

describe('roadmaps, progress, revisions and rebase', () => {
  beforeEach(async () => {
    await resetDb();
    await createUser();
  });

  it('progress excludes archived items and handles empty roadmaps', async () => {
    const c = await login();
    const rm = (await c.post('/roadmaps', { title: 'Custom', kind: 'CUSTOM' })).body.data;
    let detail = (await c.get(`/roadmaps/${rm.id}`)).body.data;
    expect(detail.progress).toMatchObject({ total: 0, percent: 0 });
    const s = (await c.post(`/roadmaps/${rm.id}/subjects`, { title: 'S1' })).body.data;
    const t1 = (await c.post(`/subjects/${s.id}/topics`, { title: 'T1' })).body.data;
    const t2 = (await c.post(`/subjects/${s.id}/topics`, { title: 'T2' })).body.data;
    await c.post(`/subjects/${s.id}/topics`, { title: 'Sub of T2', parentId: t2.id });
    await c.patch(`/topics/${t1.id}`, { status: 'COMPLETED' });
    detail = (await c.get(`/roadmaps/${rm.id}`)).body.data;
    expect(detail.progress).toMatchObject({ total: 3, completed: 1, percent: 33.3 });
    await c.del(`/topics/${t2.id}`); // archive
    detail = (await c.get(`/roadmaps/${rm.id}`)).body.data;
    expect(detail.progress.total).toBe(2);
    const list = (await c.get('/roadmaps')).body.data;
    expect(list[0].progress.percent).toBe(50);
  });

  it('topic completion schedules revisions at 1,3,… days; reverting removes open ones', async () => {
    const c = await login();
    const rm = (await c.post('/roadmaps', { title: 'R' })).body.data;
    const s = (await c.post(`/roadmaps/${rm.id}/subjects`, { title: 'S' })).body.data;
    const t = (await c.post(`/subjects/${s.id}/topics`, { title: 'T' })).body.data;
    await c.patch(`/topics/${t.id}`, { status: 'COMPLETED' });
    const revs = await prisma.revision.findMany({ where: { topicId: t.id } });
    expect(revs).toHaveLength(1);
    expect(revs[0].dueDate.toISOString().slice(0, 10)).toBe(addDays(todayIST(), 1));

    const done = await c.post(`/revisions/${revs[0].id}/complete`, { rating: 'GOOD' });
    expect(done.status).toBe(200);
    expect(done.body.data.next.intervalIndex).toBe(1);
    expect(done.body.data.next.dueDate).toBe(addDays(todayIST(), 3));
    // idempotent
    const again = await c.post(`/revisions/${revs[0].id}/complete`, { rating: 'GOOD' });
    expect(again.body.data.alreadyCompleted).toBe(true);
    expect(await prisma.revision.count({ where: { topicId: t.id } })).toBe(2);
    // topic status unchanged by review
    expect((await prisma.topic.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('COMPLETED');

    await c.patch(`/topics/${t.id}`, { status: 'LEARNING' });
    expect(await prisma.revision.count({ where: { topicId: t.id, completedAt: null } })).toBe(0);
    expect(await prisma.revision.count({ where: { topicId: t.id } })).toBe(1);
  });

  it('rebase previews, then shifts only pending plan days', async () => {
    const u = await prisma.user.findFirstOrThrow();
    await seedOwner(u.id);
    const c = await login();
    const exam = await prisma.roadmap.findFirstOrThrow({ where: { seedKey: 'cspdcl-programmer' } });
    const days = await prisma.planDay.findMany({ where: { roadmapId: exam.id }, orderBy: { dayNumber: 'asc' } });
    await c.patch(`/plan-days/${days[0].id}`, { status: 'DONE' });
    const original = days.map((d) => d.date.toISOString().slice(0, 10));

    const preview = await c.post(`/roadmaps/${exam.id}/rebase`, { startDate: '2026-12-20', apply: false });
    expect(preview.body.data.applied).toBe(false);
    expect(preview.body.data.changes).toHaveLength(59);
    expect(preview.body.data.changes[0]).toMatchObject({ from: original[1], to: '2026-12-20' });
    expect((await prisma.planDay.findUniqueOrThrow({ where: { id: days[1].id } })).date.toISOString().slice(0, 10)).toBe(original[1]);

    await c.post(`/roadmaps/${exam.id}/rebase`, { startDate: '2026-12-20', apply: true });
    const after = await prisma.planDay.findMany({ where: { roadmapId: exam.id }, orderBy: { dayNumber: 'asc' } });
    expect(after[0].date.toISOString().slice(0, 10)).toBe(original[0]);
    expect(after[1].date.toISOString().slice(0, 10)).toBe('2026-12-20');
    expect(after[59].date.toISOString().slice(0, 10)).toBe(addDays('2026-12-20', 58));
    expect(after[0].status).toBe('DONE');
  });

  it('prerequisites and resources are owner-validated and deduplicated', async () => {
    const c = await login();
    const rm = (await c.post('/roadmaps', { title: 'R' })).body.data;
    const s = (await c.post(`/roadmaps/${rm.id}/subjects`, { title: 'S' })).body.data;
    const a = (await c.post(`/subjects/${s.id}/topics`, { title: 'A' })).body.data;
    const b = (await c.post(`/subjects/${s.id}/topics`, { title: 'B' })).body.data;
    expect((await c.patch(`/topics/${b.id}`, { prerequisiteIds: [b.id] })).status).toBe(400);
    expect((await c.patch(`/topics/${b.id}`, { prerequisiteIds: [a.id] })).status).toBe(200);
    const detail = (await c.get(`/topics/${b.id}`)).body.data;
    expect(detail.prerequisites[0].prerequisite.id).toBe(a.id);
    const r1 = await c.post('/resources', { title: 'Doc', url: 'https://example.com/doc', topicId: a.id });
    const r2 = await c.post('/resources', { title: 'Doc again', url: 'https://example.com/doc', topicId: a.id });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(200);
    expect(r2.body.data.id).toBe(r1.body.data.id);
  });
});
