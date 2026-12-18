import { describe, expect, it } from 'vitest';
import { adaptiveMcqTarget, classifyMastery, dayBreakdown, examBuffer, planReschedule, subtopicsOf, type ReschedDay } from '../src/exam-plan.js';

const ans = (correct: number, wrong: number) => [...Array(correct).fill(true), ...Array(wrong).fill(false)];

describe('classifyMastery (test performance, not checkboxes)', () => {
  const base = { status: 'NOT_STARTED' as const, studyMinutes: 0, answers: [] as boolean[], overdueRevision: false, successfulPracticeSessions: 2 };
  it('a completion checkbox alone is never "Mastered"', () => {
    expect(classifyMastery({ ...base, status: 'MASTERED' })).toBe('PRACTICE_PENDING');
    expect(classifyMastery({ ...base, status: 'COMPLETED' })).toBe('PRACTICE_PENDING');
  });
  it('studying without tests is "Learning"; nothing is "Not started"', () => {
    expect(classifyMastery({ ...base, status: 'LEARNING' })).toBe('LEARNING');
    expect(classifyMastery({ ...base, studyMinutes: 30 })).toBe('LEARNING');
    expect(classifyMastery(base)).toBe('NOT_STARTED');
  });
  it('mastered needs ≥8 answers at ≥80% accuracy', () => {
    expect(classifyMastery({ ...base, status: 'COMPLETED', answers: ans(7, 0) })).toBe('PRACTICE_PENDING');
    expect(classifyMastery({ ...base, status: 'COMPLETED', answers: ans(9, 1) })).toBe('MASTERED');
    expect(classifyMastery({ ...base, status: 'COMPLETED', answers: ans(8, 2) })).toBe('PRACTICE_PENDING');
    expect(classifyMastery({ ...base, answers: ans(10, 0), successfulPracticeSessions: 1 })).toBe('NOT_STARTED');
    expect(classifyMastery({ ...base, answers: ans(8, 2), masteryThreshold: 80 })).toBe('MASTERED');
  });
  it('low accuracy or an overdue review means "Revision required" once studied', () => {
    expect(classifyMastery({ ...base, status: 'COMPLETED', answers: ans(2, 4) })).toBe('REVISION_REQUIRED');
    expect(classifyMastery({ ...base, status: 'COMPLETED', answers: ans(9, 1), overdueRevision: true })).toBe('REVISION_REQUIRED');
    // a weak diagnostic on an unstudied topic is not a "revision"
    expect(classifyMastery({ ...base, answers: ans(1, 5) })).toBe('NOT_STARTED');
  });
  it('uses only the most recent 20 answers', () => {
    const old = ans(0, 30);
    expect(classifyMastery({ ...base, status: 'COMPLETED', answers: [...old, ...ans(20, 0)] })).toBe('MASTERED');
  });
});

describe('adaptiveMcqTarget', () => {
  it('scales with difficulty and performance', () => {
    expect(adaptiveMcqTarget('EASY', null, 0).target).toBe(15);
    expect(adaptiveMcqTarget('HARD', null, 0).target).toBe(30);
    expect(adaptiveMcqTarget('MEDIUM', 50, 10).target).toBe(30);
    expect(adaptiveMcqTarget('MEDIUM', 95, 10).target).toBe(10);
    expect(adaptiveMcqTarget('MEDIUM', 50, 3).target).toBe(20); // too few answers to adapt
  });
});

describe('dayBreakdown', () => {
  const topics = [
    { id: 'a', title: 'CPU Scheduling', details: 'FCFS, SJF, SRTF; Round Robin', estimatedMinutes: 90, difficulty: 'HARD' as const },
    { id: 'b', title: 'Processes', details: 'PCB, states', estimatedMinutes: 60, difficulty: 'MEDIUM' as const },
  ];
  it('splits a learning day into concepts, examples, MCQs, mistakes and general within the budget', () => {
    const r = dayBreakdown({ kind: 'study', phase: 'learning', budget: 210, topics, general: { title: 'CG Geography' } });
    const kinds = r.sessions.map((s) => s.kind);
    expect(kinds).toEqual(['concept', 'examples', 'concept', 'examples', 'mcq', 'mistakes', 'general']);
    expect(r.totalMinutes).toBeLessThanOrEqual(210);
    expect(r.totalMinutes).toBeGreaterThanOrEqual(200);
    expect(r.sessions[0].items).toEqual(['FCFS', 'SJF', 'SRTF', 'Round Robin']);
    // 30 hard + 20 medium = 50 wanted, capped to 35% of the remaining time (55 min ≈ 45 questions)
    expect(r.mcqTarget).toBe(45);
  });
  it('scales with the daily budget and includes due revisions', () => {
    const small = dayBreakdown({ kind: 'study', phase: 'learning', budget: 120, topics, dueRevisions: 2 });
    expect(small.totalMinutes).toBeLessThanOrEqual(120);
    expect(small.sessions.some((s) => s.kind === 'revision')).toBe(true);
    expect(small.overflowMinutes).toBeGreaterThan(0);
  });
  it('day 1 starts with the 50-question diagnostic until it is taken', () => {
    const r = dayBreakdown({ kind: 'diagnostic', phase: 'learning', budget: 210, topics: [topics[1]] });
    expect(r.sessions[0]).toMatchObject({ kind: 'diagnostic', minutes: 60 });
    const done = dayBreakdown({ kind: 'diagnostic', phase: 'learning', budget: 210, topics: [topics[1]], diagnosticDone: true });
    expect(done.sessions.some((s) => s.kind === 'diagnostic')).toBe(false);
  });
  it('checkpoint, mock and final revision days follow their own templates', () => {
    const cp = dayBreakdown({ kind: 'checkpoint', phase: 'checkpoint', budget: 210, topics: [], revisionTopics: [{ ...topics[0], carriedFromDay: 3 }] });
    expect(cp.sessions.map((s) => s.kind)).toEqual(['test', 'analysis', 'backlog']);
    expect(cp.sessions[2].note).toBe('Moved from Day 3');
    const mock = dayBreakdown({ kind: 'mock', phase: 'final', budget: 210, topics: [] });
    expect(mock.sessions[0]).toMatchObject({ kind: 'mock', minutes: 120 });
    expect(mock.mcqTarget).toBe(100);
    const rev = dayBreakdown({ kind: 'revision', phase: 'final', budget: 210, topics: [], revisionTopics: topics });
    expect(rev.sessions.map((s) => s.kind)).toEqual(['revision', 'mcq', 'general']);
  });
  it('subtopics parser', () => {
    expect(subtopicsOf('Super, candidate, primary keys; relational algebra')).toEqual(['Super', 'candidate', 'primary keys', 'relational algebra']);
  });
});

describe('planReschedule', () => {
  const D = (n: number, date: string, status: ReschedDay['status'], phase: string): ReschedDay => ({ id: `d${n}`, dayNumber: n, date, status, phase });
  const days = [
    D(1, '2026-12-01', 'DONE', 'learning'),
    D(2, '2026-12-02', 'PENDING', 'learning'),
    D(3, '2026-12-03', 'PENDING', 'learning'),
    D(4, '2026-12-04', 'PENDING', 'checkpoint'),
    D(5, '2026-12-05', 'PENDING', 'learning'),
    D(6, '2026-12-06', 'PENDING', 'checkpoint'),
    D(7, '2026-12-07', 'PENDING', 'final'),
  ];
  it('absorbs missed learning days into upcoming checkpoints without moving the end date', () => {
    const r = planReschedule(days, '2026-12-04');
    expect(r.strategy).toBe('absorb');
    expect(r.absorbed).toEqual([
      { dayId: 'd2', dayNumber: 2, intoDayId: 'd4', intoDayNumber: 4 },
      { dayId: 'd3', dayNumber: 3, intoDayId: 'd6', intoDayNumber: 6 },
    ]);
    expect(r.shifts).toEqual([]);
    expect(r.newEndDate).toBe('2026-12-07');
  });
  it('falls back to shifting when misses exceed checkpoints; completed days never move', () => {
    const r = planReschedule(days, '2026-12-06');
    expect(r.absorbed.map((a) => a.intoDayNumber)).toEqual([6]);
    expect(r.shifts.find((s) => s.id === 'd1')).toBeUndefined();
    expect(r.shifts.find((s) => s.id === 'd3')).toEqual({ id: 'd3', from: '2026-12-03', to: '2026-12-06' });
  });
  it('shift strategy moves every pending day; nothing missed means nothing to do', () => {
    expect(planReschedule(days, '2026-12-02').strategy).toBe('none');
    const r = planReschedule(days, '2026-12-04', 'shift');
    expect(r.absorbed).toEqual([]);
    expect(r.newEndDate).toBe('2026-12-09');
  });
  it('exam buffer', () => {
    expect(examBuffer('2027-02-04', '2027-02-10')).toBe(6);
    expect(examBuffer('2027-02-04', null)).toBeNull();
  });
});

describe('dayBreakdown never exceeds the budget', () => {
  it('holds for every budget 60–420 and 1–3 topics', () => {
    const t = (id: string, m: number) => ({ id, title: id, estimatedMinutes: m, difficulty: 'MEDIUM' as const });
    for (let b = 60; b <= 420; b += 5)
      for (const topics of [[t('a', 90)], [t('a', 45), t('b', 75)], [t('a', 60), t('b', 90), t('c', 30)]])
        for (const dueRevisions of [0, 3]) {
          const r = dayBreakdown({ kind: 'study', phase: 'learning', budget: b, topics, dueRevisions });
          expect(r.totalMinutes).toBeLessThanOrEqual(Math.max(60, b));
        }
  });
});
