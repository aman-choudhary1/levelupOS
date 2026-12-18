import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, dateOnly, toLocalDate, tutorModes, tutorReportSchema, type TutorReport, type TutorUnit } from '@levelup/shared';
import { prisma } from '../src/db.js';
import { readCurriculum, seedOwner } from '../src/services/seed.js';
import { createUser, login, resetDb, type Client } from './helpers.js';

const timezone = 'Asia/Kolkata';
const today = () => toLocalDate(new Date(), timezone);

describe('CSPDCL tutor', () => {
  let client: Client;
  let ownerId: string;
  beforeEach(async () => {
    await resetDb();
    const user = await createUser();
    ownerId = user.id;
    await seedOwner(ownerId);
    client = await login();
  });

  async function prompt(day: number, mode: keyof typeof tutorModes, unitId?: string) {
    const res = await client.post(`/exam/tutor/${day}/prompt`, { mode, unitId });
    expect(res.status, JSON.stringify(res.body.error)).toBe(201);
    const text: string = res.body.data.prompt;
    return { text, report: tutorReportSchema.parse(JSON.parse(text.slice(text.lastIndexOf('\n\n{') + 2))) };
  }

  async function importReport(report: TutorReport) {
    const preview = await client.post('/exam/tutor/import', { report });
    expect(preview.status, JSON.stringify(preview.body.error)).toBe(200);
    const applied = await client.post('/exam/tutor/import', { report, confirmation: preview.body.data.digest });
    expect(applied.status, JSON.stringify(applied.body.error)).toBe(200);
    return preview.body.data;
  }

  it('audits the master curriculum and identifies workload conflicts', async () => {
    const { units, plan } = readCurriculum();
    const audit = (await client.get('/exam/curriculum-audit')).body.data;
    expect(audit.missing).toEqual([]);
    expect(audit.rows).toHaveLength(392);
    expect(new Set(units.map((u) => u.id)).size).toBe(392);
    expect(plan.days.map((d) => d.day)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
    expect(plan.days.filter((d) => d.kind === 'mock').map((d) => d.day)).toEqual([47, 48, 50, 51, 53, 54, 56, 57, 58, 60]);
    expect(units.find((u) => u.title === 'B+ trees')).toMatchObject({ day: 9, section: 'technical' });
    expect(units.find((u) => u.title === 'Energy-sector current affairs')).toMatchObject({ day: 46, section: 'general' });
    expect(units.find((u) => u.title === 'Generics')).toMatchObject({ day: 7 });
    expect(audit.overloads).toContainEqual(expect.objectContaining({ day: 10, budget: 210 }));
    const day = (await client.get('/exam/tutor?day=18')).body.data;
    expect(day.breakdown.sessions.map((s: { minutes: number }) => s.minutes)).toEqual([20, 75, 30, 40, 15, 30]);
  });

  it('generates the complete set of scoped prompt variants with actual units and teaching instructions', async () => {
    const setup = await prompt(1, 'complete');
    const id = setup.report.topicsRemaining[0];
    await importReport({
      ...setup.report, topicsRemaining: setup.report.topicsRemaining.filter((u) => u !== id),
      topicsPartiallyCompleted: [id], questionsAttempted: 1, wrongAnswers: 1,
      assessmentResults: [{ topicId: id, skill: 'output-tracing', questionsAttempted: 1, correctAnswers: 0, wrongAnswers: 1, skippedAnswers: 0 }],
      mistakes: [{ topicId: id, note: 'Confused declaration and initialization' }],
    });
    for (const mode of Object.keys(tutorModes) as (keyof typeof tutorModes)[]) {
      const { text, report } = await prompt(mode === 'weekly' ? 7 : mode === 'mock' ? 47 : 1, mode, id);
      expect(text).toContain('CSPDCL Programmer (Post Code 23)');
      expect(text).toContain('wait for my reply');
      expect(text).toContain('verify from current reliable sources');
      expect(report.topicsRemaining.length).toBeGreaterThan(0);
      if (mode === 'deep') expect(report.topicsRemaining).toEqual([id]);
      if (mode === 'continue') expect(text).toContain('Confused declaration and initialization');
      if (mode === 'diagnostic') expect(report.topicsRemaining).toHaveLength(50);
      if (mode === 'mock') expect(report.topicsRemaining).toHaveLength(100);
      if (mode === 'weekly') expect(report.topicsRemaining).toEqual([id]);
    }
  });

  it('previews changes, rejects invalid scores and scope, advances supported progress and blocks duplicate or stale imports', async () => {
    const old = await prompt(18, 'complete');
    const { report: template } = await prompt(18, 'technical');
    const ids = template.topicsRemaining;
    const assessmentResults = ids.map((topicId) => ({
      topicId, skill: 'numerical' as const, questionsAttempted: 1, correctAnswers: 1, wrongAnswers: 0, skippedAnswers: 0,
    }));
    const report: TutorReport = {
      ...template, sessionStatus: 'complete', topicsCompleted: ids, topicsRemaining: [], assessmentResults,
      questionsAttempted: ids.length, correctAnswers: ids.length, technicalNotes: 'Recomputed the Gantt chart', observedStudyMinutes: null,
    };
    expect((await client.post('/exam/tutor/import', { report: { ...report, correctAnswers: 50 } })).status).toBe(400);
    expect((await client.post('/exam/tutor/import', { report: { ...report, mistakes: [{ topicId: 'unknown', note: 'x' }] } })).status).toBe(400);
    expect((await client.post('/exam/tutor/import', { report, confirmation: '0'.repeat(64) })).status).toBe(400);
    const topic = await prisma.topic.findFirstOrThrow({ where: { seedKey: 'exam-subject-02-topic-03' } });
    const preview = await client.post('/exam/tutor/import', { report });
    expect(preview.body.data.completed).toHaveLength(ids.length);
    expect((await prisma.topic.findUniqueOrThrow({ where: { id: topic.id } })).status).toBe('NOT_STARTED');
    const c2 = await login((await createUser('another@test.local')).email);
    expect((await c2.post('/exam/tutor/import', { report })).status).toBe(404);
    const duplicate = await Promise.all([
      client.post('/exam/tutor/import', { report, confirmation: preview.body.data.digest }),
      client.post('/exam/tutor/import', { report, confirmation: preview.body.data.digest }),
    ]);
    expect(duplicate.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await prisma.topic.findUniqueOrThrow({ where: { id: topic.id } })).status).toBe('COMPLETED');
    expect(await prisma.note.count({ where: { ownerId, category: 'Exam' } })).toBe(1);
    const first = await prisma.revision.findFirstOrThrow({ where: { topicId: topic.id } });
    expect(dateOnly(first.dueDate)).toBe(addDays(today(), 1));
    const next = await client.post(`/revisions/${first.id}/complete`, { rating: 'GOOD' });
    expect(next.status).toBe(200);
    expect(next.body.data.next.dueDate.slice(0, 10)).toBe(addDays(today(), 3));
    expect((await client.post('/exam/tutor/import', { report: {
      ...old.report, topicsPartiallyCompleted: [ids[0]], topicsRemaining: old.report.topicsRemaining.filter((id) => id !== ids[0]),
    } })).status).toBe(409);
    await seedOwner(ownerId);
    const workspace = (await client.get('/exam/tutor?day=18')).body.data;
    expect(workspace.lesson.filter((u: TutorUnit) => u.status === 'complete')).toHaveLength(ids.length);
    expect(workspace.analytics.masteredTopics).toBe(0);
  });

  it('imports diagnostic question counts separately from topic coverage', async () => {
    const { report } = await prompt(1, 'diagnostic');
    const units = readCurriculum().units;
    const assessmentResults = report.topicsRemaining.map((topicId, i) => ({
      topicId, skill: units.find((u) => u.id === topicId)!.section === 'general' ? 'general' as const : 'concept' as const,
      questionsAttempted: 1, correctAnswers: Number(i < 40), wrongAnswers: Number(i >= 40), skippedAnswers: 0,
    }));
    const preview = await importReport({ ...report, assessmentResults, questionsAttempted: 50, correctAnswers: 40, wrongAnswers: 10 });
    expect(preview.net).toBe(37.5);
    const workspace = (await client.get('/exam/tutor?day=1')).body.data;
    expect(workspace).toMatchObject({ diagnosticDone: true, analytics: { coveredUnits: 0, masteredTopics: 0, practiced: 50 } });
  });

  it('reserves rest dates and retains completed dates and rescheduling history', async () => {
    const start = addDays(today(), 2);
    expect((await client.patch('/exam/plan/settings', { startDate: start })).status).toBe(200);
    const { day } = (await client.get('/exam/tutor?day=1')).body.data;
    await client.patch(`/plan-days/${day.id}`, { status: 'DONE' });
    const from = addDays(start, 1);
    const to = addDays(start, 2);
    expect((await client.post('/exam/plan/rest', { from, to })).status).toBe(200);
    const workspace = (await client.get('/exam/tutor?day=2')).body.data;
    expect(workspace.days[0]).toMatchObject({ date: start, status: 'DONE' });
    expect(workspace.day.date).toBe(addDays(to, 1));
    expect(workspace.day.scheduleHistory.at(-1)).toMatchObject({ from, to: addDays(to, 1), reason: 'rest period' });
    expect((await client.patch(`/exam/plan/day/${day.id}/date`, { date: addDays(start, 80) })).status).toBe(400);
    expect((await client.patch(`/exam/plan/day/${workspace.day.id}/date`, { date: addDays(start, 80) })).status).toBe(200);
    expect((await client.get('/exam/tutor?day=2')).body.data.day.scheduleHistory.at(-1).reason).toBe('manual change');
  });
});
