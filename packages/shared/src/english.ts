/**
 * English & confidence practice: transcript analysis, a transparent practice score,
 * spaced review for phrases, and request schemas. Pure and deterministic.
 */
import { z } from 'zod';

export const EnglishCategory = z.enum(['intro', 'hr', 'behavioral', 'project', 'technical', 'psu', 'situational', 'custom']);
export type EnglishCategory = z.infer<typeof EnglishCategory>;
export const ENGLISH_CATEGORY_LABEL: Record<EnglishCategory, string> = {
  intro: 'Introduction',
  hr: 'HR',
  behavioral: 'Behavioural (STAR)',
  project: 'Projects',
  technical: 'Explain technical',
  psu: 'PSU / Govt interview',
  situational: 'Situational',
  custom: 'My questions',
};
export const AnswerFramework = z.enum(['STAR', 'PREP', 'PPF', 'FREE']);
export type AnswerFramework = z.infer<typeof AnswerFramework>;
export const FRAMEWORK_TEMPLATE: Record<AnswerFramework, string> = {
  STAR: '**Situation:** \n\n**Task:** \n\n**Action:** \n\n**Result:** \n\n**Learning:** ',
  PREP: '**Point:** \n\n**Reason:** \n\n**Example:** \n\n**Point (again):** ',
  PPF: '**Present:** \n\n**Past:** \n\n**Future:** ',
  FREE: '',
};
export const FRAMEWORK_HINT: Record<AnswerFramework, string> = {
  STAR: 'Situation → Task → Action → Result (+ what you learned)',
  PREP: 'Point → Reason → Example → Point',
  PPF: 'Present → Past → Future',
  FREE: 'Free answer',
};

/** Fillers counted in a transcript. Multi-word fillers are matched first. */
export const FILLERS = ['you know', 'i mean', 'kind of', 'sort of', 'basically', 'actually', 'literally', 'like', 'um', 'umm', 'uh', 'uhh', 'hmm', 'er', 'ah'] as const;
/** Hedging phrases that make answers sound unsure. */
export const HEDGES = ['i think maybe', 'i guess', 'maybe', 'probably', 'sort of', 'kind of', 'just', 'sorry', 'i am not sure', "i'm not sure", 'perhaps'] as const;

export interface SpeechMetrics {
  words: number;
  durationSeconds: number;
  wpm: number;
  fillerCount: number;
  fillers: Record<string, number>;
  fillersPerMinute: number;
  hedgeCount: number;
  repeats: number;
  uniqueRatio: number;
  sentences: number;
  avgSentenceWords: number;
}

const countPhrase = (text: string, phrase: string) => {
  const re = new RegExp(`(?<![a-z'])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}(?![a-z'])`, 'g');
  return (text.match(re) ?? []).length;
};

export function analyzeSpeech(transcript: string, durationSeconds: number): SpeechMetrics {
  const text = transcript.toLowerCase().replace(/[’]/g, "'");
  const tokens = text.match(/[a-z0-9']+/g) ?? [];
  const words = tokens.length;
  const minutes = Math.max(durationSeconds, 1) / 60;
  // Count multi-word fillers first and blank them so "kind of" is not also counted as anything else.
  let rest = text;
  const fillers: Record<string, number> = {};
  for (const f of [...FILLERS].sort((a, b) => b.length - a.length)) {
    const n = countPhrase(rest, f);
    if (n) {
      fillers[f] = n;
      rest = rest.replace(new RegExp(`(?<![a-z'])${f.replace(/ /g, '\\s+')}(?![a-z'])`, 'g'), ' ');
    }
  }
  const fillerCount = Object.values(fillers).reduce((s, n) => s + n, 0);
  const hedgeCount = HEDGES.reduce((s, h) => s + countPhrase(text, h), 0);
  let repeats = 0;
  for (let i = 1; i < tokens.length; i++) if (tokens[i] === tokens[i - 1] && tokens[i]!.length > 0) repeats++;
  const sentences = Math.max(words ? 1 : 0, (transcript.match(/[.!?]+(\s|$)/g) ?? []).length);
  return {
    words,
    durationSeconds: Math.round(durationSeconds),
    wpm: durationSeconds > 0 ? Math.round(words / minutes) : 0,
    fillerCount,
    fillers,
    fillersPerMinute: durationSeconds > 0 ? Math.round((fillerCount / minutes) * 10) / 10 : 0,
    hedgeCount,
    repeats,
    uniqueRatio: words ? Math.round((new Set(tokens).size / words) * 100) / 100 : 0,
    sentences,
    avgSentenceWords: sentences ? Math.round(words / sentences) : 0,
  };
}

export const SelfRating = z.object({
  fluency: z.number().int().min(1).max(5),
  clarity: z.number().int().min(1).max(5),
  confidence: z.number().int().min(1).max(5),
  structure: z.number().int().min(1).max(5),
});
export type SelfRating = z.infer<typeof SelfRating>;

/** Comfortable interview pace. */
export const IDEAL_WPM = { min: 110, max: 160 } as const;

/**
 * Practice score 0–100, explained part by part:
 *  pace 25 · fillers 25 · hedging/repeats 10 · self rating 40 (or the delivery parts scaled to 100 without a rating).
 */
export function practiceScore(m: SpeechMetrics | null, rating: SelfRating | null): { score: number; parts: { label: string; points: number; max: number }[] } {
  const parts: { label: string; points: number; max: number }[] = [];
  if (m && m.words >= 10) {
    const pace = m.wpm >= IDEAL_WPM.min && m.wpm <= IDEAL_WPM.max ? 25 : Math.max(0, 25 - Math.round(Math.min(Math.abs(m.wpm - (m.wpm < IDEAL_WPM.min ? IDEAL_WPM.min : IDEAL_WPM.max)), 60) / 2.4));
    parts.push({ label: 'Pace', points: pace, max: 25 });
    parts.push({ label: 'Few fillers', points: Math.max(0, 25 - Math.round(m.fillersPerMinute * 5)), max: 25 });
    parts.push({ label: 'Sounds sure', points: Math.max(0, 10 - (m.hedgeCount + m.repeats) * 2), max: 10 });
  }
  if (rating) {
    const avg = (rating.fluency + rating.clarity + rating.confidence + rating.structure) / 4;
    parts.push({ label: 'Your rating', points: Math.round(((avg - 1) / 4) * 40), max: 40 });
  }
  const max = parts.reduce((s, p) => s + p.max, 0);
  const got = parts.reduce((s, p) => s + p.points, 0);
  return { score: max ? Math.round((got / max) * 100) : 0, parts };
}

/** Short, specific coaching tips from the metrics. */
export function speechTips(m: SpeechMetrics): string[] {
  const tips: string[] = [];
  if (m.words < 10) return ['Speak for at least 30–60 seconds so the analysis means something.'];
  if (m.wpm > IDEAL_WPM.max) tips.push(`You spoke at ${m.wpm} words/min — slow down a little (aim ${IDEAL_WPM.min}–${IDEAL_WPM.max}). Pause after each key point.`);
  else if (m.wpm < IDEAL_WPM.min) tips.push(`${m.wpm} words/min is slow — prepare the first sentence so you start strongly, then keep moving.`);
  else tips.push(`Good pace (${m.wpm} words/min).`);
  const top = Object.entries(m.fillers).sort((a, b) => b[1] - a[1])[0];
  if (m.fillersPerMinute >= 3 && top) tips.push(`${m.fillerCount} fillers (${m.fillersPerMinute}/min), most often “${top[0]}”. Replace it with a short silent pause.`);
  else if (m.fillerCount > 0 && top) tips.push(`Only ${m.fillerCount} filler(s) — nice. Watch “${top[0]}”.`);
  else tips.push('No fillers detected — excellent control.');
  if (m.hedgeCount >= 2) tips.push(`${m.hedgeCount} unsure phrases (“maybe”, “I guess”, “just”…). State your point directly: “I did…”, “I believe…”.`);
  if (m.repeats >= 2) tips.push(`${m.repeats} repeated words in a row (“I I”, “the the”). Slow down at the start of sentences.`);
  if (m.avgSentenceWords > 30) tips.push('Very long sentences — break them up; one idea per sentence.');
  if (m.uniqueRatio > 0 && m.uniqueRatio < 0.4 && m.words > 80) tips.push('Many repeated words — try one new action verb (implemented, led, improved, optimised).');
  return tips;
}

/** Phrase review intervals in days (same rhythm as topic revisions). */
export const PHRASE_INTERVALS = [1, 3, 7, 15, 30] as const;
export type ReviewGrade = 'again' | 'good' | 'easy';
export function nextPhraseReview(intervalIndex: number, grade: ReviewGrade): { intervalIndex: number; days: number } {
  const i = grade === 'again' ? 0 : Math.min(PHRASE_INTERVALS.length - 1, intervalIndex + (grade === 'easy' ? 2 : 1));
  return { intervalIndex: i, days: grade === 'again' ? 1 : PHRASE_INTERVALS[i]! };
}

/** Consecutive local days with practice, ending today (or yesterday if not yet practised today). */
export function practiceStreak(days: string[], today: string): number {
  const set = new Set(days);
  const prev = (d: string) => {
    const t = new Date(`${d}T00:00:00Z`);
    t.setUTCDate(t.getUTCDate() - 1);
    return t.toISOString().slice(0, 10);
  };
  let d = set.has(today) ? today : prev(today);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = prev(d);
  }
  return n;
}

/* ───────────── request schemas ───────────── */
export const createEnglishQuestionSchema = z.object({
  question: z.string().trim().min(3).max(500),
  category: EnglishCategory.default('custom'),
  framework: AnswerFramework.default('PREP'),
  tips: z.string().trim().max(2000).nullish(),
});
export const updateEnglishQuestionSchema = z.object({
  question: z.string().trim().min(3).max(500).optional(),
  category: EnglishCategory.optional(),
  framework: AnswerFramework.optional(),
  tips: z.string().trim().max(2000).nullish(),
  answer: z.string().max(20_000).nullish(),
  ready: z.boolean().optional(),
  favorite: z.boolean().optional(),
  archived: z.boolean().optional(),
});
export const createSpeakingAttemptSchema = z.object({
  questionId: z.string().uuid().nullish(),
  mode: z.enum(['practice', 'mock', 'free']).default('practice'),
  mockId: z.string().max(60).nullish(),
  durationSeconds: z.number().int().min(1).max(3600),
  transcript: z.string().max(30_000).default(''),
  rating: SelfRating.nullish(),
  notes: z.string().max(5000).nullish(),
});
export const createPhraseSchema = z.object({
  kind: z.enum(['phrase', 'word', 'correction']).default('phrase'),
  text: z.string().trim().min(1).max(500),
  meaning: z.string().trim().max(1000).nullish(),
  example: z.string().trim().max(1000).nullish(),
});
export const updatePhraseSchema = createPhraseSchema.partial().extend({ archived: z.boolean().optional() });
export const reviewPhraseSchema = z.object({ grade: z.enum(['again', 'good', 'easy']) });
export const englishFeedbackSchema = z.object({
  question: z.string().max(500).default(''),
  transcript: z.string().trim().min(20, 'Speak or type at least a few sentences first').max(6000),
  confirmed: z.boolean().default(false),
});
