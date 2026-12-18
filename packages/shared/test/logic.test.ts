import { describe, expect, it } from 'vitest';
import {
  scoreAttempt,
  nextRevision,
  habitStreaks,
  habitConsistency,
  productivityScore,
  recurrenceDates,
  rebasePlan,
  percent,
  levelFromXp,
  computeXp,
  DEFAULT_SCORE_WEIGHTS,
} from '../src/logic.js';

function exam(correct: number, wrong: number, skipped: number) {
  const keys: Record<string, string> = {};
  const answers: Record<string, string | null> = {};
  let i = 0;
  for (let c = 0; c < correct; c++, i++) { keys[`q${i}`] = 'A'; answers[`q${i}`] = 'A'; }
  for (let w = 0; w < wrong; w++, i++) { keys[`q${i}`] = 'A'; answers[`q${i}`] = 'B'; }
  for (let s = 0; s < skipped; s++, i++) { keys[`q${i}`] = 'A'; answers[`q${i}`] = null; }
  return scoreAttempt(keys, answers);
}

describe('exam scoring (+1 / -0.25 / 0)', () => {
  it('88 correct, 7 wrong, 5 skipped = 86.25', () => {
    const r = exam(88, 7, 5);
    expect(r.score).toBe(86.25);
    expect(r.scoreQuarters).toBe(345);
    expect([r.correct, r.wrong, r.skipped]).toEqual([88, 7, 5]);
  });
  it('all wrong = -25', () => expect(exam(0, 100, 0).score).toBe(-25));
  it('all skipped = 0', () => expect(exam(0, 0, 100).score).toBe(0));
  it('unanswered keys missing from answers count as skipped', () => {
    expect(scoreAttempt({ a: 'A', b: 'B' }, { a: 'A' })).toMatchObject({ correct: 1, skipped: 1, score: 1 });
  });
});

describe('spaced repetition', () => {
  it('GOOD advances through 1,3,7,15,30 then finishes', () => {
    expect(nextRevision(0, 'GOOD', '2026-12-07')).toEqual({ intervalIndex: 1, dueDate: '2026-12-10' });
    expect(nextRevision(3, 'GOOD', '2026-12-07')).toEqual({ intervalIndex: 4, dueDate: '2027-01-06' });
    expect(nextRevision(4, 'GOOD', '2026-12-07')).toBeNull();
  });
  it('AGAIN resets, HARD repeats, EASY skips', () => {
    expect(nextRevision(3, 'AGAIN', '2026-12-07')?.intervalIndex).toBe(0);
    expect(nextRevision(2, 'HARD', '2026-12-07')).toEqual({ intervalIndex: 2, dueDate: '2026-12-14' });
    expect(nextRevision(1, 'EASY', '2026-12-07')?.intervalIndex).toBe(3);
    expect(nextRevision(3, 'EASY', '2026-12-07')?.intervalIndex).toBe(4);
  });
});

describe('habit streaks', () => {
  const weekdays = [1, 2, 3, 4, 5]; // Mon–Fri
  it('weekends (unscheduled) and REST days do not break streaks', () => {
    // 2026-12-07 is a Monday
    const logs = {
      '2026-12-07': 'DONE', '2026-12-08': 'DONE', '2026-12-09': 'REST', '2026-12-10': 'DONE', '2026-12-11': 'DONE',
      '2026-12-14': 'DONE',
    } as const;
    expect(habitStreaks(weekdays, { ...logs }, '2026-12-15', '2026-12-07')).toEqual({ current: 5, best: 5 });
  });
  it('a missed scheduled day resets the streak', () => {
    const logs = { '2026-12-07': 'DONE', '2026-12-08': 'DONE', '2026-12-10': 'DONE' } as const;
    expect(habitStreaks(weekdays, { ...logs }, '2026-12-11', '2026-12-07')).toEqual({ current: 1, best: 2 });
  });
  it('consistency excludes rest days', () => {
    const logs = { '2026-12-07': 'DONE', '2026-12-08': 'REST', '2026-12-09': 'SKIPPED' } as const;
    expect(habitConsistency(weekdays, { ...logs }, '2026-12-07', '2026-12-09')).toEqual({ scheduled: 2, done: 1, rate: 50 });
  });
});

describe('productivity score', () => {
  it('renormalises when components are unplanned', () => {
    const r = productivityScore({
      task: { done: 2, target: 4 },
      learning: { done: 0, target: 0 },
      practice: { done: 0, target: 0 },
      habits: { done: 0, target: 0 },
      career: { done: 0, target: 0 },
    });
    expect(r.score).toBe(50);
    expect(r.components.find((c) => c.key === 'task')?.effectiveWeight).toBe(100);
  });
  it('caps each ratio at 1 and total at 100', () => {
    const all = { done: 10, target: 1 };
    expect(productivityScore({ task: all, learning: all, practice: all, habits: all, career: all }).score).toBe(100);
  });
  it('null when nothing planned', () => {
    const z = { done: 0, target: 0 };
    expect(productivityScore({ task: z, learning: z, practice: z, habits: z, career: z }, DEFAULT_SCORE_WEIGHTS).score).toBeNull();
  });
  it('weighted example', () => {
    const r = productivityScore({
      task: { done: 1, target: 1 }, // 30
      learning: { done: 105, target: 210 }, // 12.5
      practice: { done: 0, target: 40 }, // 0
      habits: { done: 3, target: 4 }, // 11.25
      career: { done: 0, target: 0 }, // excluded
    });
    expect(r.score).toBe(Math.round(((30 + 12.5 + 0 + 11.25) / 90) * 100));
  });
});

describe('recurrence', () => {
  it('weekly on Mon/Wed', () => {
    expect(recurrenceDates({ type: 'WEEKLY', weekdays: [1, 3] }, '2026-12-01', null, '2026-12-07', '2026-12-13')).toEqual([
      '2026-12-07',
      '2026-12-09',
    ]);
  });
  it('monthly clamps to last day of month', () => {
    expect(recurrenceDates({ type: 'MONTHLY', dayOfMonth: 31 }, '2027-01-01', null, '2027-02-01', '2027-02-28')).toEqual(['2027-02-28']);
  });
  it('respects start and end dates', () => {
    expect(recurrenceDates({ type: 'DAILY' }, '2026-12-08', '2026-12-09', '2026-12-01', '2026-12-31')).toEqual(['2026-12-08', '2026-12-09']);
  });
  it('weekdays only', () => {
    expect(recurrenceDates({ type: 'WEEKDAYS' }, '2026-12-01', null, '2026-12-11', '2026-12-14')).toEqual(['2026-12-11', '2026-12-14']);
  });
});

describe('plan rebase', () => {
  it('shifts pending days only, preserving spacing', () => {
    const days = [
      { id: 'a', dayNumber: 1, date: '2026-12-07', status: 'DONE' as const },
      { id: 'b', dayNumber: 2, date: '2026-12-08', status: 'PENDING' as const },
      { id: 'c', dayNumber: 3, date: '2026-12-09', status: 'PENDING' as const },
    ];
    expect(rebasePlan(days, '2026-12-12')).toEqual([
      { id: 'b', from: '2026-12-08', to: '2026-12-12' },
      { id: 'c', from: '2026-12-09', to: '2026-12-13' },
    ]);
  });
});

describe('progress & xp', () => {
  it('percent handles zero denominator', () => {
    expect(percent(0, 0)).toBe(0);
    expect(percent(1, 3)).toBe(33.3);
  });
  it('levels', () => {
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(100).level).toBe(2);
    expect(levelFromXp(299).level).toBe(2);
    expect(levelFromXp(300).level).toBe(3);
    expect(
      computeXp({ studyMinutes: 60, topicsCompleted: 1, revisionsDone: 0, problemsSolved: 0, questionsAnswered: 0, tasksCompleted: 0, habitCheckIns: 0, applicationsSent: 0 }),
    ).toBe(85);
  });
});
