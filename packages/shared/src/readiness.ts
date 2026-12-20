/**
 * Readiness scores for the exam and for job interviews. Pure, transparent formulas:
 * every score is a weighted sum of named parts so the UI can show exactly why.
 */

export interface ScorePart {
  key: string;
  label: string;
  /** 0–100 for this part. Null = no data yet (the part's weight is redistributed). */
  value: number | null;
  weight: number;
  detail: string;
}

export function weighted(parts: ScorePart[]): number | null {
  const known = parts.filter((p) => p.value !== null);
  const w = known.reduce((s, p) => s + p.weight, 0);
  if (!w) return null;
  return Math.round(known.reduce((s, p) => s + (p.value as number) * p.weight, 0) / w);
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export interface ExamInput {
  mastery: Record<string, number>; // NOT_STARTED, LEARNING, PRACTICE_PENDING, REVISION_REQUIRED, MASTERED
  planDaysTotal: number;
  planDaysDone: number;
  planDaysDue: number; // days whose date is today or earlier
  answered: number;
  correct: number;
  mockPercents: number[]; // most recent last; net score as % of max
  studyDaysLast14: number;
  overdueRevisions: number;
}

/** Mastery credit per state. */
export const MASTERY_CREDIT: Record<string, number> = { NOT_STARTED: 0, LEARNING: 0.25, PRACTICE_PENDING: 0.45, REVISION_REQUIRED: 0.35, MASTERED: 1 };

export function examReadiness(i: ExamInput) {
  const topics = Object.values(i.mastery).reduce((s, n) => s + n, 0);
  const masteryValue = topics ? (Object.entries(i.mastery).reduce((s, [k, n]) => s + (MASTERY_CREDIT[k] ?? 0) * n, 0) / topics) * 100 : 0;
  const acc = i.answered >= 20 ? (i.correct / i.answered) * 100 : null;
  const lastMocks = i.mockPercents.slice(-3);
  const parts: ScorePart[] = [
    { key: 'mastery', label: 'Topic mastery', value: Math.round(masteryValue), weight: 30, detail: `${i.mastery.MASTERED ?? 0}/${topics} topics mastered (from your test answers)` },
    { key: 'accuracy', label: 'MCQ accuracy', value: acc === null ? null : Math.round(acc), weight: 25, detail: i.answered >= 20 ? `${i.correct}/${i.answered} correct` : `needs 20+ answered questions (${i.answered} so far)` },
    { key: 'coverage', label: 'Plan coverage', value: i.planDaysTotal ? Math.round(pct(i.planDaysDone, i.planDaysTotal)) : null, weight: 20, detail: `${i.planDaysDone}/${i.planDaysTotal} plan days done` },
    { key: 'mocks', label: 'Full mocks', value: lastMocks.length ? Math.round(clamp(lastMocks.reduce((s, x) => s + x, 0) / lastMocks.length)) : null, weight: 15, detail: lastMocks.length ? `average of last ${lastMocks.length} mock(s)` : 'no full mock yet' },
    { key: 'consistency', label: 'Consistency', value: Math.round(pct(i.studyDaysLast14, 14)), weight: 10, detail: `studied on ${i.studyDaysLast14} of the last 14 days` },
  ];
  const score = weighted(parts);
  // Rough marks estimate for a 100-question paper with +1 / −0.25, from your own answers. Not an official prediction.
  let estimate: { low: number; mid: number; high: number; basis: string } | null = null;
  if (i.answered >= 40) {
    const a = i.correct / i.answered;
    const attemptRate = 0.85;
    const mid = Math.round(100 * attemptRate * (a - 0.25 * (1 - a)));
    const spread = i.answered >= 200 ? 5 : i.answered >= 100 ? 8 : 12;
    estimate = { low: Math.max(0, mid - spread), mid: Math.max(0, mid), high: Math.min(100, mid + spread), basis: `${i.answered} answered questions, assuming you attempt ~85 of 100` };
  }
  return { score, parts, estimate, behindDays: Math.max(0, i.planDaysDue - i.planDaysDone) };
}

export interface InterviewInput {
  dsaTotal: number;
  dsaSolved: number;
  dsaSections: { total: number; solved: number }[];
  englishReady: number;
  englishTotal: number;
  englishAvgScore: number | null;
  englishCoreReady: number; // intro + hr + behavioural ready
  englishCoreTotal: number;
  sdTopicsDone: number;
  sdTopicsTotal: number;
  projectsActiveOrDone: number;
  documentedProjects?: number;
  independentSolves?: number;
}

export function interviewReadiness(i: InterviewInput) {
  const sectionsHalf = i.dsaSections.filter((s) => s.total && s.solved / s.total >= 0.5).length;
  const coverage = i.dsaTotal ? 0.7 * pct(i.dsaSolved, i.dsaTotal) + 0.3 * pct(sectionsHalf, i.dsaSections.length || 1) : null;
  const dsa = coverage === null || i.independentSolves === undefined ? coverage :
    0.55 * coverage + 0.45 * pct(i.independentSolves, i.dsaTotal);
  const english = i.englishTotal ? 0.4 * pct(i.englishCoreReady, i.englishCoreTotal || 1) + 0.25 * pct(i.englishReady, i.englishTotal) + 0.35 * (i.englishAvgScore ?? 0) : null;
  const parts: ScorePart[] = [
    { key: 'dsa', label: 'DSA', value: dsa === null ? null : Math.round(dsa), weight: 35, detail: i.dsaTotal ? `${i.dsaSolved}/${i.dsaTotal} solved · ${sectionsHalf}/${i.dsaSections.length} patterns ≥ 50% · ${i.independentSolves ?? 0} latest solves without hints` : 'import your DSA sheet' },
    { key: 'english', label: 'Communication', value: english === null ? null : Math.round(english), weight: 30, detail: `${i.englishReady}/${i.englishTotal} answers ready · avg speaking score ${i.englishAvgScore ?? '—'}` },
    { key: 'sd', label: 'System design', value: i.sdTopicsTotal ? Math.round(pct(i.sdTopicsDone, i.sdTopicsTotal)) : null, weight: 20, detail: `${i.sdTopicsDone}/${i.sdTopicsTotal} topics done` },
    { key: 'projects', label: 'Projects', value: Math.min(100, Math.min(2,i.projectsActiveOrDone) * 20 + Math.min(2,i.documentedProjects ?? i.projectsActiveOrDone) * 30), weight: 15, detail: `${i.projectsActiveOrDone} active or completed · ${i.documentedProjects ?? 0} with portfolio stories` },
  ];
  return { score: weighted(parts), parts };
}

export interface NextAction {
  key: string;
  title: string;
  why: string;
  href: string;
  minutes: number;
  priority: number;
}

export function rankActions(actions: NextAction[], limit = 6): NextAction[] {
  return [...actions].sort((a, b) => b.priority - a.priority || a.minutes - b.minutes).slice(0, limit);
}

/** Days until a date (local ISO dates). Negative = past. */
export function daysUntil(today: string, target: string): number {
  return Math.round((Date.parse(`${target}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
}
