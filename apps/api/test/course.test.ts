import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { createUser, login, resetDb } from './helpers.js';

describe('AI Engineering from Scratch course', () => {
  beforeEach(resetDb);

  it('installs all phases and lessons once, tracks progress and skips revisions by default', async () => {
    await createUser();
    const agent = await login();
    const before = await agent.get('/courses/ai-from-scratch').expect(200);
    expect(before.body.data.installed).toBe(false);
    expect(before.body.data.lessons).toBe(542);

    const first = await agent.post('/courses/ai-from-scratch/install').expect(200);
    expect(first.body.data.added).toBe(542);
    const again = await agent.post('/courses/ai-from-scratch/install').expect(200);
    expect(again.body.data.added).toBe(0);

    const v = (await agent.get('/courses/ai-from-scratch').expect(200)).body.data;
    expect(v.phases).toHaveLength(20);
    expect(v.meta).toMatchObject({ path: 'deep', autoRevisions: false });
    expect(v.stats.allTotal).toBe(542);
    expect(v.stats.total).toBe(529);
    expect(v.next.quizCount).toBeGreaterThan(0);
    expect(v.next.title).toBe('What Is Machine Learning');
    const lesson = (await agent.get('/courses/ai-from-scratch/lesson/' + v.next.id).expect(200)).body.data;
    expect(lesson.questions.length).toBeGreaterThan(1);
    expect(lesson.body).toContain('Learning Objectives');
    const launch = () =>
      agent.post('/courses/ai-from-scratch/project/' + v.next.id, { title: 'ML API', brief: 'Ship the baseline' }).expect(200);
    const firstProject = await launch();
    expect((await launch()).body.data.id).toBe(firstProject.body.data.id);
    expect(await prisma.milestone.count({ where: { projectId: firstProject.body.data.id } })).toBe(5);
    const job = (await agent.patch('/courses/ai-from-scratch/settings', { path: 'job' }).expect(200)).body.data;
    expect(job.path).toBe('job');
    const legacy = (await agent.get('/courses/ai-from-scratch')).body.data;
    expect(legacy.next.title).toBe('Dev Environment');
    await agent.patch('/courses/ai-from-scratch/settings', { path: 'developer' }).expect(200);
    expect(legacy.next.url).toBe('https://aiengineeringfromscratch.com/learn/setup-and-tooling/dev-environment');

    await agent.patch(`/topics/${v.next.id}`, { status: 'COMPLETED' }).expect(200);
    expect(await prisma.revision.count({ where: { topicId: v.next.id } })).toBe(0);
    const after = (await agent.get('/courses/ai-from-scratch').expect(200)).body.data;
    expect(after.stats.total).toBe(100);
    expect(after.stats.done).toBe(1);
    expect(after.stats.doneToday).toBe(1);
    expect(after.next.id).not.toBe(v.next.id);

    // Opt in to spaced revisions → the next finished lesson is scheduled.
    await agent.patch('/courses/ai-from-scratch/settings', { autoRevisions: true, path: 'all' }).expect(200);
    await agent.patch(`/topics/${after.next.id}`, { status: 'COMPLETED' }).expect(200);
    expect(await prisma.revision.count({ where: { topicId: after.next.id } })).toBe(1);
    const all = (await agent.get('/courses/ai-from-scratch').expect(200)).body.data;
    expect(all.stats.total).toBe(542);

    const r = (await agent.get('/readiness').expect(200)).body.data;
    expect(r.actions.map((a: { key: string }) => a.key)).toContain('ai-course');
  });
});
