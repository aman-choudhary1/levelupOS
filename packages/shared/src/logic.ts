import { addDays, diffDays, weekdayOf, eachDay, endOfMonth } from './dates.js';

/* ───────────────────────── Progress ───────────────────────── */

/** Percentage 0–100 with one decimal; zero denominator → 0. */
export function percent(done: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((Math.min(done, total) / total) * 1000) / 10;
}

/* ───────────────────────── Exam scoring ───────────────────────── */

export interface ScoringRules {
  correct: number;
  wrong: number;
  unanswered: number;
}
export const DEFAULT_SCORING: ScoringRules = { correct: 1, wrong: -0.25, unanswered: 0 };

export interface ScoreResult {
  correct: number;
  wrong: number;
  skipped: number;
  /** Score in quarter-mark integer units (avoids float rounding). */
  scoreQuarters: number;
  score: number;
}

/**
 * Score an attempt. `answers` maps question key → selected option key (or null).
 * `keys` maps question key → correct option key. Only questions in `keys` count.
 */
export function scoreAttempt(
  keys: Record<string, string>,
  answers: Record<string, string | null | undefined>,
  rules: ScoringRules = DEFAULT_SCORING,
): ScoreResult {
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  for (const [qKey, correctKey] of Object.entries(keys)) {
    const selected = answers[qKey];
    if (selected === null || selected === undefined || selected === '') skipped++;
    else if (selected === correctKey) correct++;
    else wrong++;
  }
  const q = (n: number) => Math.round(n * 4);
  const scoreQuarters = correct * q(rules.correct) + wrong * q(rules.wrong) + skipped * q(rules.unanswered);
  return { correct, wrong, skipped, scoreQuarters, score: scoreQuarters / 4 };
}

/* ───────────────────────── Spaced repetition ───────────────────────── */

export const REVISION_INTERVALS = [1, 3, 7, 15, 30] as const;
export type ReviewRating = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';

/**
 * Given the interval index just completed and the rating, return the next
 * interval index and its due date, or null when the schedule is finished.
 *  AGAIN → restart at first interval; HARD → repeat same interval;
 *  GOOD → next interval; EASY → skip one interval.
 */
export function nextRevision(
  completedIndex: number,
  rating: ReviewRating,
  completedOn: string,
): { intervalIndex: number; dueDate: string } | null {
  let idx: number;
  switch (rating) {
    case 'AGAIN':
      idx = 0;
      break;
    case 'HARD':
      idx = completedIndex;
      break;
    case 'GOOD':
      idx = completedIndex + 1;
      break;
    case 'EASY':
      idx = completedIndex + 2;
      break;
  }
  if (idx >= REVISION_INTERVALS.length) {
    if (rating === 'EASY' && completedIndex + 1 < REVISION_INTERVALS.length) idx = REVISION_INTERVALS.length - 1;
    else return null;
  }
  return { intervalIndex: idx, dueDate: addDays(completedOn, REVISION_INTERVALS[idx]) };
}

export function firstRevision(completedOn: string): { intervalIndex: number; dueDate: string } {
  return { intervalIndex: 0, dueDate: addDays(completedOn, REVISION_INTERVALS[0]) };
}

/* ───────────────────────── Habit streaks ───────────────────────── */

export type HabitLogStatus = 'DONE' | 'SKIPPED' | 'REST';

/**
 * Current and best streak counted in completed scheduled days.
 * Unscheduled weekdays and REST days neither break nor extend a streak.
 * Today being unlogged does not break the current streak (day isn't over).
 */
export function habitStreaks(
  scheduledWeekdays: number[],
  logs: Record<string, HabitLogStatus>,
  today: string,
  createdOn: string,
): { current: number; best: number } {
  const scheduled = new Set(scheduledWeekdays.length ? scheduledWeekdays : [0, 1, 2, 3, 4, 5, 6]);
  const start = createdOn < today ? createdOn : today;
  const logDates = Object.keys(logs).sort();
  const from = logDates.length && logDates[0] < start ? logDates[0] : start;
  let run = 0;
  let best = 0;
  for (const day of eachDay(from, today)) {
    const status = logs[day];
    const isScheduled = scheduled.has(weekdayOf(day));
    if (status === 'DONE') {
      run++;
    } else if (status === 'REST' || !isScheduled) {
      // neutral
    } else if (day === today) {
      // pending today — neutral
    } else {
      run = 0;
    }
    best = Math.max(best, run);
  }
  return { current: run, best };
}

/** Completion rate (0–100) over scheduled days in range (REST excluded). */
export function habitConsistency(
  scheduledWeekdays: number[],
  logs: Record<string, HabitLogStatus>,
  from: string,
  to: string,
): { scheduled: number; done: number; rate: number } {
  const scheduled = new Set(scheduledWeekdays.length ? scheduledWeekdays : [0, 1, 2, 3, 4, 5, 6]);
  let s = 0;
  let d = 0;
  for (const day of eachDay(from, to)) {
    const status = logs[day];
    if (status === 'REST') continue;
    if (scheduled.has(weekdayOf(day))) {
      s++;
      if (status === 'DONE') d++;
    } else if (status === 'DONE') {
      // bonus completion on unscheduled day counts as done but not as required
      d++;
      s++;
    }
  }
  return { scheduled: s, done: d, rate: percent(d, s) };
}

/* ───────────────────────── Recurrence ───────────────────────── */

export type RecurrenceRule =
  | { type: 'DAILY' }
  | { type: 'WEEKDAYS' }
  | { type: 'WEEKLY'; weekdays: number[] }
  | { type: 'MONTHLY'; dayOfMonth: number }
  | { type: 'INTERVAL'; everyDays: number };

/** Dates (inclusive range) on which a recurring template produces a task. */
export function recurrenceDates(
  rule: RecurrenceRule,
  startDate: string,
  endDate: string | null,
  from: string,
  to: string,
): string[] {
  const lo = from > startDate ? from : startDate;
  const hi = endDate && endDate < to ? endDate : to;
  if (lo > hi) return [];
  return eachDay(lo, hi).filter((day) => {
    const wd = weekdayOf(day);
    switch (rule.type) {
      case 'DAILY':
        return true;
      case 'WEEKDAYS':
        return wd >= 1 && wd <= 5;
      case 'WEEKLY':
        return rule.weekdays.includes(wd);
      case 'MONTHLY': {
        const dom = Number(day.slice(8, 10));
        const last = Number(endOfMonth(day).slice(8, 10));
        return dom === Math.min(rule.dayOfMonth, last);
      }
      case 'INTERVAL':
        return diffDays(startDate, day) % Math.max(1, rule.everyDays) === 0;
    }
  });
}

/* ───────────────────────── Plan rebase ───────────────────────── */

export interface PlanDayLike {
  id: string;
  dayNumber: number;
  date: string;
  status: 'PENDING' | 'DONE' | 'SKIPPED';
}

/**
 * Shift remaining (PENDING) days so the first pending day lands on `newStart`,
 * preserving relative spacing. Completed/skipped days keep their dates.
 */
export function rebasePlan(days: PlanDayLike[], newStart: string): { id: string; from: string; to: string }[] {
  const pending = days.filter((d) => d.status === 'PENDING').sort((a, b) => a.dayNumber - b.dayNumber);
  if (!pending.length) return [];
  const shift = diffDays(pending[0].date, newStart);
  return pending.map((d) => ({ id: d.id, from: d.date, to: addDays(d.date, shift) }));
}

/* ───────────────────────── Productivity score ───────────────────────── */

export interface ScoreWeights {
  task: number;
  learning: number;
  practice: number;
  habits: number;
  career: number;
}
export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = { task: 30, learning: 25, practice: 20, habits: 15, career: 10 };

export interface ScoreComponentInput {
  done: number;
  target: number;
}
export type ScoreInputs = Record<keyof ScoreWeights, ScoreComponentInput>;

export interface ProductivityScore {
  score: number | null;
  components: { key: keyof ScoreWeights; weight: number; effectiveWeight: number; ratio: number; included: boolean; done: number; target: number }[];
}

/**
 * Weighted daily score. Components with target 0 are "unplanned" and excluded;
 * remaining weights are renormalised. Each ratio is capped at 1; score capped at 100.
 * Returns null score when nothing was planned.
 */
export function productivityScore(inputs: ScoreInputs, weights: ScoreWeights = DEFAULT_SCORE_WEIGHTS): ProductivityScore {
  const keys = Object.keys(weights) as (keyof ScoreWeights)[];
  const included = keys.filter((k) => inputs[k].target > 0 && weights[k] > 0);
  const totalWeight = included.reduce((s, k) => s + weights[k], 0);
  const components = keys.map((k) => {
    const inc = included.includes(k);
    const ratio = inputs[k].target > 0 ? Math.min(1, inputs[k].done / inputs[k].target) : 0;
    return {
      key: k,
      weight: weights[k],
      effectiveWeight: inc && totalWeight ? Math.round((weights[k] / totalWeight) * 1000) / 10 : 0,
      ratio: Math.round(ratio * 1000) / 1000,
      included: inc,
      done: inputs[k].done,
      target: inputs[k].target,
    };
  });
  if (!totalWeight) return { score: null, components };
  const raw = included.reduce((s, k) => s + weights[k] * Math.min(1, inputs[k].done / inputs[k].target), 0) / totalWeight;
  return { score: Math.min(100, Math.round(raw * 100)), components };
}

/* ───────────────────────── XP & levels (derived from real activity) ───────────────────────── */

export interface XpInputs {
  studyMinutes: number;
  topicsCompleted: number;
  revisionsDone: number;
  problemsSolved: number;
  questionsAnswered: number;
  tasksCompleted: number;
  habitCheckIns: number;
  applicationsSent: number;
}
export const XP_RULES: Record<keyof XpInputs, number> = {
  studyMinutes: 1,
  topicsCompleted: 25,
  revisionsDone: 10,
  problemsSolved: 20,
  questionsAnswered: 1,
  tasksCompleted: 5,
  habitCheckIns: 5,
  applicationsSent: 15,
};

export function computeXp(inputs: XpInputs): number {
  return (Object.keys(XP_RULES) as (keyof XpInputs)[]).reduce((s, k) => s + Math.max(0, inputs[k]) * XP_RULES[k], 0);
}

/** Level n requires 100 * n * (n + 1) / 2 cumulative XP (100, 300, 600 …). */
export function levelFromXp(xp: number): { level: number; currentLevelXp: number; nextLevelXp: number; progress: number } {
  let level = 1;
  const need = (n: number) => (100 * n * (n + 1)) / 2;
  while (xp >= need(level)) level++;
  const base = level === 1 ? 0 : need(level - 1);
  const next = need(level);
  return { level, currentLevelXp: xp - base, nextLevelXp: next - base, progress: percent(xp - base, next - base) };
}
