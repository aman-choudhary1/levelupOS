/**
 * CSPDCL exam-plan logic (pure, deterministic, unit-tested):
 *  - topic mastery from real answers + study status + revisions
 *  - adaptive MCQ targets
 *  - day session breakdown inside a configurable daily budget
 *  - intelligent rescheduling that never rewrites completed history
 */
import { diffDays } from './dates.js';
import { rebasePlan } from './logic.js';

/* ───────────────────────── Mastery ───────────────────────── */
export type MasteryState = 'NOT_STARTED' | 'LEARNING' | 'PRACTICE_PENDING' | 'REVISION_REQUIRED' | 'MASTERED';
export const MASTERY_LABEL: Record<MasteryState, string> = {
  NOT_STARTED: 'Not started',
  LEARNING: 'Learning',
  PRACTICE_PENDING: 'Practice pending',
  REVISION_REQUIRED: 'Revision required',
  MASTERED: 'Mastered',
};
export const MASTERY_RULES = {
  /** Answers needed before accuracy is trusted. */
  minAnswersForSignal: 5,
  /** Answers needed before a topic can be called mastered. */
  minAnswersForMastery: 8,
  masteredAccuracy: 85,
  revisionAccuracy: 60,
  /** Accuracy is measured over the most recent answers only. */
  recentWindow: 20,
} as const;

export interface MasteryInput {
  /** The owner's study status (a checkbox, not evidence of mastery). */
  status: 'NOT_STARTED' | 'LEARNING' | 'COMPLETED' | 'MASTERED';
  studyMinutes: number;
  /** Answers in submitted tests, most recent last: true = correct. */
  answers: boolean[];
  overdueRevision: boolean;
  masteryThreshold?: number;
  successfulPracticeSessions?: number;
}

export function topicAccuracy(answers: boolean[]): { answered: number; accuracy: number | null } {
  const recent = answers.slice(-MASTERY_RULES.recentWindow);
  if (!recent.length) return { answered: answers.length, accuracy: null };
  return { answered: answers.length, accuracy: Math.round((recent.filter(Boolean).length / recent.length) * 1000) / 10 };
}

/**
 * Mastery is decided by test performance. A completion checkbox alone can never
 * make a topic "Mastered" — at most "Practice pending".
 */
export function classifyMastery(i: MasteryInput): MasteryState {
  const { answered, accuracy } = topicAccuracy(i.answers);
  const studied = i.status !== 'NOT_STARTED' || i.studyMinutes > 0;
  const R = MASTERY_RULES;
  if (studied && answered >= R.minAnswersForSignal && accuracy !== null && accuracy < R.revisionAccuracy) return 'REVISION_REQUIRED';
  if (studied && i.overdueRevision) return 'REVISION_REQUIRED';
  if (answered >= R.minAnswersForMastery && accuracy !== null && accuracy >= (i.masteryThreshold ?? R.masteredAccuracy) && (i.successfulPracticeSessions ?? 0) >= 2) return 'MASTERED';
  if (i.status === 'COMPLETED' || i.status === 'MASTERED') return 'PRACTICE_PENDING';
  if (studied && answered >= R.minAnswersForSignal) return 'PRACTICE_PENDING';
  if (studied) return 'LEARNING';
  return 'NOT_STARTED';
}

/* ───────────────────────── Adaptive MCQ targets ───────────────────────── */
export type TopicDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export const BASE_MCQ: Record<TopicDifficulty, number> = { EASY: 15, MEDIUM: 20, HARD: 30 };

/** More questions where you are weak or the topic is hard; fewer once you are consistently accurate. */
export function adaptiveMcqTarget(difficulty: TopicDifficulty | null | undefined, accuracy: number | null, answered: number): { target: number; reason: string } {
  const base = BASE_MCQ[difficulty ?? 'MEDIUM'];
  let mult = 1;
  let reason = `${(difficulty ?? 'MEDIUM').toLowerCase()} topic`;
  if (answered >= MASTERY_RULES.minAnswersForSignal && accuracy !== null) {
    if (accuracy < 60) [mult, reason] = [1.5, `accuracy ${accuracy}% — extra practice`];
    else if (accuracy < 75) [mult, reason] = [1.25, `accuracy ${accuracy}% — more practice`];
    else if (accuracy >= 90) [mult, reason] = [0.6, `accuracy ${accuracy}% — maintenance only`];
    else if (accuracy >= 80) [mult, reason] = [0.8, `accuracy ${accuracy}% — light practice`];
    else reason = `accuracy ${accuracy}%`;
  }
  return { target: Math.max(10, Math.round((base * mult) / 5) * 5), reason };
}

/* ───────────────────────── Day session breakdown ───────────────────────── */
export interface SessionTopic {
  id: string;
  title: string;
  details?: string | null;
  estimatedMinutes?: number | null;
  difficulty?: TopicDifficulty | null;
  accuracy?: number | null;
  answered?: number;
  carriedFromDay?: number | null;
}
export type PlanSessionKind = 'diagnostic' | 'concept' | 'examples' | 'mcq' | 'revision' | 'mistakes' | 'general' | 'test' | 'mock' | 'analysis' | 'backlog';
export interface DaySession {
  kind: PlanSessionKind;
  title: string;
  minutes: number;
  topicId?: string;
  items?: string[];
  mcqTarget?: number;
  note?: string;
}
export interface DayBreakdownInput {
  kind: string;
  phase: 'learning' | 'checkpoint' | 'final' | null;
  budget: number;
  topics: SessionTopic[];
  /** Topics to revise on final revision days / backlog on checkpoints. */
  revisionTopics?: SessionTopic[];
  general?: { id?: string; title: string } | null;
  dueRevisions?: number;
  diagnosticDone?: boolean;
}
export interface DayBreakdown {
  sessions: DaySession[];
  mcqTarget: number;
  totalMinutes: number;
  /** Estimated learning time that did not fit today’s budget (minutes). */
  overflowMinutes: number;
}

const r5 = (n: number) => Math.max(0, Math.round(n / 5) * 5);
const floor5 = (n: number) => Math.max(0, Math.floor(n / 5) * 5);
const MCQ_MINUTES = 1.2;

/** Split syllabus details into subtopics ("A, B; C and D" → [A, B, C, D]). */
export function subtopicsOf(details: string | null | undefined): string[] {
  if (!details) return [];
  return details
    .split(/[;,]|\band\b/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1)
    .slice(0, 12);
}

export function dayBreakdown(d: DayBreakdownInput): DayBreakdown {
  const B = Math.max(60, d.budget);
  const normalGeneral = Math.round(B * 30 / 210);
  const diagnostic = d.kind === 'diagnostic' && !d.diagnosticDone;
  const general = diagnostic ? Math.min(normalGeneral, Math.max(0, B - 60)) : normalGeneral;
  const s: DaySession[] = [];
  const due = d.dueRevisions ?? 0;
  const revisionSlot = due ? r5(Math.min(30, Math.max(10, due * 8))) : 0;
  let overflow = 0;

  if (d.phase === 'checkpoint') {
    const test = 60;
    const analysis = Math.min(45, B - test);
    s.push({ kind: 'test', title: 'Cumulative test (50 Q · 60 min · +1/−0.25)', minutes: test, note: 'Covers every topic learned so far, 20% general section.' });
    s.push({ kind: 'analysis', title: 'Mistake analysis of the test', minutes: analysis, note: 'Classify each wrong answer: concept gap, careless, or guessed.' });
    const backlog = d.revisionTopics ?? [];
    const rest = B - test - analysis;
    if (backlog.length) {
      const each = Math.floor(rest / backlog.length);
      backlog.forEach((t, i) => s.push({ kind: 'backlog', title: `Backlog: ${t.title}`, minutes: each + Number(i < rest % backlog.length), topicId: t.id, items: subtopicsOf(t.details), note: t.carriedFromDay ? `Moved from Day ${t.carriedFromDay}` : undefined }));
      overflow = Math.max(0, backlog.reduce((sum, item) => sum + (item.estimatedMinutes ?? 0), 0) - rest);
    } else {
      if (revisionSlot) s.push({ kind: 'revision', title: `Spaced revision: ${due} due topic${due > 1 ? 's' : ''}`, minutes: Math.min(rest, revisionSlot) });
      const left = rest - Math.min(rest, revisionSlot);
      if (left > 0) s.push({ kind: 'revision', title: 'Revise weak topics from the test', minutes: left });
    }
    return finish(s, 50, overflow);
  }

  if (d.kind === 'mock') {
    s.push({ kind: 'mock', title: 'Full mock (100 Q · 120 min · 80 technical + 20 general · +1/−0.25/0)', minutes: 120 });
    s.push({ kind: 'analysis', title: 'Mock analysis: every wrong and skipped question', minutes: Math.min(60, B - 120) });
    const rest = B - 120 - Math.min(60, B - 120);
    if (rest > 0) s.push({ kind: 'revision', title: revisionSlot ? `Spaced revision: ${due} due` : 'Revise weakest section', minutes: rest });
    return finish(s, 100, Math.max(0, 120 - B));
  }

  if (d.phase === 'final') {
    const rev = d.revisionTopics ?? [];
    const mcq = rev.length ? r5(Math.min(60, B * 0.25)) : 0;
    const studyMinutes = B - general - mcq - revisionSlot;
    if (rev.length) {
      const per = Math.max(10, r5(studyMinutes / rev.length));
      // Group into a single readable block per subject-sized chunk.
      s.push({ kind: 'revision', title: `Revise ${rev.length} topics`, minutes: Math.min(studyMinutes, per * rev.length), items: rev.map((t) => t.title) });
      s.push({ kind: 'mcq', title: 'Mixed MCQs on today’s revision topics', minutes: mcq, mcqTarget: Math.round(mcq / MCQ_MINUTES) });
    } else {
      s.push({ kind: 'revision', title: d.kind === 'revision' ? 'Targeted revision (weak topics / formula sheets)' : 'Revision', minutes: studyMinutes });
    }
    if (revisionSlot) s.push({ kind: 'revision', title: `Spaced revision: ${due} due topic${due > 1 ? 's' : ''}`, minutes: revisionSlot });
    s.push({ kind: 'general', title: `General: ${d.general?.title ?? 'mixed general-section practice'}`, minutes: general, topicId: d.general?.id });
    return finish(s, rev.length ? Math.round(mcq / MCQ_MINUTES) : 0, overflow);
  }

  /* Learning day */
  let available = B - general;
  if (diagnostic) {
    s.push({ kind: 'diagnostic', title: 'Diagnostic test: 50 Q · 60 min (baseline, all subjects)', minutes: 60, note: 'Sets your baseline; MCQ targets adapt to it.' });
    const analysis = Math.min(15, B - 60 - general);
    s.push({ kind: 'analysis', title: 'Review diagnostic results', minutes: analysis });
    available -= 60 + analysis;
  }
  const mistakes = Math.min(B >= 150 ? 15 : 10, available);
  const reviews = Math.min(revisionSlot, available - mistakes);
  available -= mistakes + reviews;
  const targets = d.topics.map((t) => adaptiveMcqTarget(t.difficulty, t.accuracy ?? null, t.answered ?? 0));
  let mcqTarget = targets.reduce((a, t) => a + t.target, 0);
  let mcqMinutes = r5(mcqTarget * MCQ_MINUTES);
  const mcqCap = floor5(available * 0.35);
  const wanted = mcqTarget;
  if (mcqMinutes > mcqCap) {
    mcqMinutes = mcqCap;
    mcqTarget = Math.floor(mcqCap / MCQ_MINUTES);
  }
  const learn = Math.max(0, available - mcqMinutes);
  const weights = d.topics.map((t) => t.estimatedMinutes ?? 60);
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  // Round each share DOWN to 5 minutes and give the remainder to the first topic, so the day never exceeds the budget.
  const f5 = (n: number) => Math.floor(n / 5) * 5;
  const shares = weights.map((w) => f5((learn * w) / totalW));
  if (shares.length) shares[0] += f5(learn - shares.reduce((x, y) => x + y, 0));
  d.topics.forEach((t, i) => {
    const share = shares[i];
    const concept = r5(share * 0.6);
    const examples = Math.max(0, share - concept);
    overflow += Math.max(0, (t.estimatedMinutes ?? 0) - share);
    s.push({ kind: 'concept', title: `Concepts: ${t.title}`, minutes: concept, topicId: t.id, items: subtopicsOf(t.details), note: t.carriedFromDay ? `Moved from Day ${t.carriedFromDay}` : undefined });
    s.push({ kind: 'examples', title: `Worked examples & numericals: ${t.title}`, minutes: examples, topicId: t.id });
  });
  if (d.topics.length) {
    s.push({
      kind: 'mcq',
      title: `MCQ practice (${mcqTarget} questions)`,
      minutes: mcqMinutes,
      mcqTarget,
      items: d.topics.map((t, i) => `${t.title}: ${targets[i].target} (${targets[i].reason})`),
      note: mcqTarget < wanted ? `${wanted} recommended; capped at ${mcqTarget} to fit today’s time — do the rest on the checkpoint day.` : undefined,
    });
  }
  if (reviews) s.push({ kind: 'revision', title: `Spaced revision: ${due} due topic${due > 1 ? 's' : ''}`, minutes: reviews });
  s.push({ kind: 'mistakes', title: 'Mistake analysis & notes', minutes: mistakes, note: 'Log every wrong MCQ in the mistake notebook with the reason.' });
  s.push({ kind: 'general', title: `General: ${d.general?.title ?? 'general-section practice'}`, minutes: general, topicId: d.general?.id });
  return finish(s, d.topics.length ? mcqTarget : 0, overflow);
}

function finish(s: DaySession[], mcqTarget: number, overflow: number): DayBreakdown {
  const sessions = s.filter((x) => x.minutes > 0);
  return { sessions, mcqTarget, totalMinutes: sessions.reduce((a, x) => a + x.minutes, 0), overflowMinutes: r5(overflow) };
}

/* ───────────────────────── Intelligent rescheduling ───────────────────────── */
export interface ReschedDay {
  id: string;
  dayNumber: number;
  date: string;
  status: 'PENDING' | 'DONE' | 'SKIPPED';
  phase: string | null;
}
export interface RescheduleResult {
  strategy: 'absorb' | 'shift' | 'none';
  /** Missed learning days whose topics move into an upcoming checkpoint day. */
  absorbed: { dayId: string; dayNumber: number; intoDayId: string; intoDayNumber: number }[];
  /** Date changes for pending days (completed/skipped days never move). */
  shifts: { id: string; from: string; to: string }[];
  missed: number;
  newEndDate: string | null;
}

/**
 * 'absorb' (default): each missed learning day is merged into the next upcoming checkpoint
 * (checkpoints reserve time for backlog), so the end date does not move. Anything that cannot
 * be absorbed (more misses than checkpoints, or a missed checkpoint/mock) is handled by shifting
 * the remaining pending days so the earliest one starts today.
 * 'shift': move every pending day so the earliest pending day starts today.
 */
export function planReschedule(days: ReschedDay[], today: string, strategy: 'absorb' | 'shift' = 'absorb'): RescheduleResult {
  const sorted = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  const missed = sorted.filter((d) => d.status === 'PENDING' && d.date < today);
  const lastDate = (list: ReschedDay[]) => (list.length ? list.reduce((m, d) => (d.date > m ? d.date : m), list[0].date) : null);
  if (!missed.length) return { strategy: 'none', absorbed: [], shifts: [], missed: 0, newEndDate: lastDate(sorted) };

  const absorbed: RescheduleResult['absorbed'] = [];
  if (strategy === 'absorb') {
    const checkpoints = sorted.filter((d) => d.status === 'PENDING' && d.phase === 'checkpoint' && d.date >= today);
    let ci = 0;
    for (const m of missed) {
      if (m.phase !== 'learning' || ci >= checkpoints.length) continue;
      absorbed.push({ dayId: m.id, dayNumber: m.dayNumber, intoDayId: checkpoints[ci].id, intoDayNumber: checkpoints[ci].dayNumber });
      ci++;
    }
  }
  const absorbedIds = new Set(absorbed.map((a) => a.dayId));
  const remaining = sorted.filter((d) => !absorbedIds.has(d.id));
  const stillMissed = remaining.some((d) => d.status === 'PENDING' && d.date < today);
  const shifts = stillMissed || strategy === 'shift' ? rebasePlan(remaining, today).filter((c) => c.from !== c.to) : [];
  const shiftMap = new Map(shifts.map((x) => [x.id, x.to]));
  const finalDates = remaining.map((d) => ({ ...d, date: shiftMap.get(d.id) ?? d.date }));
  return { strategy: absorbed.length ? 'absorb' : 'shift', absorbed, shifts, missed: missed.length, newEndDate: lastDate(finalDates) };
}

/** Days between plan end and exam (negative = plan ends after the exam). */
export function examBuffer(planEnd: string | null, examDate: string | null): number | null {
  if (!planEnd || !examDate) return null;
  return diffDays(planEnd, examDate);
}
