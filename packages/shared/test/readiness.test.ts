import { describe, expect, it } from 'vitest';
import { daysUntil, examReadiness, interviewReadiness, rankActions, weighted } from '../src/readiness.js';

describe('readiness', () => {
  it('redistributes weight of parts without data', () => {
    expect(weighted([{ key: 'a', label: 'a', value: 80, weight: 30, detail: '' }, { key: 'b', label: 'b', value: null, weight: 70, detail: '' }])).toBe(80);
    expect(weighted([{ key: 'a', label: 'a', value: null, weight: 1, detail: '' }])).toBeNull();
  });

  it('exam readiness from mastery, accuracy, coverage, mocks and consistency', () => {
    const empty = examReadiness({ mastery: { NOT_STARTED: 100 }, planDaysTotal: 60, planDaysDone: 0, planDaysDue: 0, answered: 0, correct: 0, mockPercents: [], studyDaysLast14: 0, overdueRevisions: 0 });
    expect(empty.score).toBe(0);
    expect(empty.estimate).toBeNull();
    const r = examReadiness({ mastery: { MASTERED: 50, NOT_STARTED: 50 }, planDaysTotal: 60, planDaysDone: 30, planDaysDue: 33, answered: 200, correct: 140, mockPercents: [50, 60, 70], studyDaysLast14: 14, overdueRevisions: 2 });
    // mastery 50, accuracy 70, coverage 50, mocks 60, consistency 100
    expect(r.score).toBe(Math.round((50 * 30 + 70 * 25 + 50 * 20 + 60 * 15 + 100 * 10) / 100));
    expect(r.behindDays).toBe(3);
    // 0.85 × (0.7 − 0.25 × 0.3) × 100 = 53.1
    expect(r.estimate).toMatchObject({ mid: 53, low: 48, high: 58 });
  });

  it('interview readiness', () => {
    const r = interviewReadiness({ dsaTotal: 100, dsaSolved: 50, dsaSections: [{ total: 10, solved: 10 }, { total: 10, solved: 0 }], englishReady: 10, englishTotal: 40, englishAvgScore: 60, englishCoreReady: 9, englishCoreTotal: 18, sdTopicsDone: 5, sdTopicsTotal: 20, projectsActiveOrDone: 1 });
    expect(r.parts.map((p) => p.value)).toEqual([50, 47, 25, 50]);
    expect(r.score).toBe(Math.round((50 * 35 + 47 * 30 + 25 * 20 + 50 * 15) / 100));
    expect(interviewReadiness({ dsaTotal: 0, dsaSolved: 0, dsaSections: [], englishReady: 0, englishTotal: 0, englishAvgScore: null, englishCoreReady: 0, englishCoreTotal: 0, sdTopicsDone: 0, sdTopicsTotal: 0, projectsActiveOrDone: 0 }).score).toBe(0);
  });

  it('ranks actions and counts days', () => {
    const a = rankActions([
      { key: 'a', title: 'a', why: '', href: '/', minutes: 30, priority: 50 },
      { key: 'b', title: 'b', why: '', href: '/', minutes: 10, priority: 90 },
      { key: 'c', title: 'c', why: '', href: '/', minutes: 5, priority: 50 },
    ]);
    expect(a.map((x) => x.key)).toEqual(['b', 'c', 'a']);
    expect(daysUntil('2026-12-15', '2027-02-04')).toBe(51);
  });
});
