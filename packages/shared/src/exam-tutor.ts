import { z } from 'zod';
import { DEFAULT_SCORING } from './logic.js';
import type { DayBreakdown, DaySession, MasteryState } from './exam-plan.js';

export const CSPDCL = {
  name: 'CSPDCL Programmer', postCode: 23, technical: 80, general: 20,
  minutes: 120, interviewMarks: 10, targetNet: 85,
  notice: 'Recruitment notice 01-01/HR/Recruitment/739106, pp. 2, 19–21',
} as const;

export const tutorModes = {
  complete: 'Start today’s complete lesson',
  technical: 'Learn technical topics only',
  general: 'Learn general section only',
  continue: 'Continue incomplete lesson',
  deep: 'Explain selected topic deeply',
  mcq: 'Practice MCQs',
  numerical: 'Numerical practice',
  revision: 'Revise today’s topics',
  recall: 'Active recall session',
  weekly: 'Weekly cumulative assessment',
  mock: 'Full mock examination',
  weak: 'Weak topic improvement',
  notes: 'Generate short revision notes',
  diagnostic: '50-question diagnostic',
} as const;

export const tutorPromptSchema = z.object({
  mode: z.enum(['complete', 'technical', 'general', 'continue', 'deep', 'mcq', 'numerical', 'revision', 'recall', 'weekly', 'mock', 'weak', 'notes', 'diagnostic']),
  unitId: z.string().max(180).optional(),
  difficulty: z.enum(['Adaptive', 'Foundation', 'Exam level', 'Challenging']).default('Adaptive'),
  language: z.enum(['Hinglish', 'English', 'Hindi']).default('Hinglish'),
});
export type TutorOptions = z.input<typeof tutorPromptSchema>;

const unitId = z.string().min(1).max(180);
const counts = {
  questionsAttempted: z.number().int().min(0).max(500),
  correctAnswers: z.number().int().min(0).max(500),
  wrongAnswers: z.number().int().min(0).max(500),
  skippedAnswers: z.number().int().min(0).max(500),
};
const consistent = (r: { questionsAttempted: number; correctAnswers: number; wrongAnswers: number }) =>
  r.questionsAttempted === r.correctAnswers + r.wrongAnswers;
export const tutorSkill = z.enum(['concept', 'numerical', 'output-tracing', 'general']);
const assessment = z.object({
  topicId: unitId,
  skill: tutorSkill,
  ...counts,
}).strict().refine(consistent, 'Attempted must equal correct plus wrong');
const topicFeedback = z.object({ topicId: unitId, note: z.string().trim().min(1).max(500) }).strict();
export const tutorReportSchema = z.object({
  schemaVersion: z.literal(1),
  sessionId: z.string().uuid(),
  dayNumber: z.number().int().min(1).max(60),
  sessionStatus: z.enum(['partial', 'complete']),
  topicsCompleted: z.array(unitId).max(600),
  topicsPartiallyCompleted: z.array(unitId).max(600),
  topicsRemaining: z.array(unitId).max(600),
  masteryEvidence: z.array(topicFeedback).max(100),
  ...counts,
  observedStudyMinutes: z.number().int().min(0).max(960).nullable(),
  mistakes: z.array(topicFeedback).max(100),
  revisionRecommendations: z.array(topicFeedback).max(100),
  technicalNotes: z.string().trim().max(5000),
  generalSectionNotes: z.string().trim().max(5000),
  assessmentResults: z.array(assessment).max(500),
}).strict().superRefine((r, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  const partition = [...r.topicsCompleted, ...r.topicsPartiallyCompleted, ...r.topicsRemaining];
  if (new Set(partition).size !== partition.length) issue('topicsCompleted', 'Report must list each assigned ID exactly once');
  if (!consistent(r)) issue('questionsAttempted', 'Attempted must equal correct plus wrong');
  if (r.sessionStatus === 'complete' && (r.topicsPartiallyCompleted.length || r.topicsRemaining.length)) issue('sessionStatus', 'Complete sessions must finish all assigned topics');
  for (const name of ['questionsAttempted', 'correctAnswers', 'wrongAnswers', 'skippedAnswers'] as const) {
    if (r.assessmentResults.reduce((sum, row) => sum + row[name], 0) !== r[name]) issue('assessmentResults', `Assessment rows must add up to ${name}`);
  }
  for (const id of r.topicsCompleted) {
    if (!r.assessmentResults.some((row) => row.topicId === id && row.correctAnswers > 0)) issue('topicsCompleted', `Completion requires a correct assessment answer for ${id}`);
  }
});

export type TutorReport = z.infer<typeof tutorReportSchema>;
export type TutorUnit = {
  id: string; topicId: string; topic: string; title: string; subject: string; section: 'technical' | 'general';
  provenance: string; difficulty: string; depth: string; minutes: number; day: number;
  status: 'remaining' | 'partial' | 'complete'; mastery: MasteryState; prerequisiteTitles: string[];
  resources: { title: string; url: string | null }[];
};

export function tutorDayBreakdown(input: {
  kind: string; budget: number; units: TutorUnit[]; backlog: TutorUnit[];
  dueCount: number; diagnosticDone: boolean;
}): DayBreakdown {
  const { budget, kind, units, backlog, dueCount, diagnosticDone } = input;
  const sessions: DaySession[] = [];
  const add = (kind: DaySession['kind'], title: string, minutes: number, items?: string[]) => {
    if (minutes > 0) sessions.push({ kind, title, minutes, items });
  };
  const scale = (minutes: number) => Math.round(budget * minutes / 210);
  const technical = units.filter((u) => u.section === 'technical' && u.status !== 'complete');
  const general = units.filter((u) => u.section === 'general' && u.status !== 'complete');
  const cost = (items: TutorUnit[]) => items.reduce((sum, u) => sum + u.minutes, 0);
  const titles = (items: TutorUnit[]) => items.map((u) => u.title);
  let mcqTarget = 0;
  let overflowMinutes = 0;
  if (kind === 'mock') {
    add('mock', 'Timed CBT practice · 80 technical and 20 general', 120);
    add('analysis', 'Grade and analyze mistakes and pacing', Math.min(60, budget - 120));
    add('revision', 'Targeted recall and due reviews', budget - 180);
    mcqTarget = 100;
    overflowMinutes = Math.max(0, 120 - budget);
  } else if (kind === 'checkpoint') {
    const analysis = Math.min(25, budget - 60);
    const review = Math.min(scale(20), Math.max(0, budget - 60 - analysis));
    const remaining = Math.max(0, budget - 60 - analysis - review);
    const carry = [...technical, ...general, ...backlog.filter((u) => u.status !== 'complete')];
    add('test', 'Cumulative practice assessment · 50 questions', 60);
    add('analysis', 'Analyze mistakes and classify weak areas', analysis);
    add('revision', 'Due reviews and test corrections', review);
    add('backlog', carry.length ? 'Supplementary concepts and backlog recovery' : 'Mixed general practice and recall', remaining, titles(carry));
    overflowMinutes = Math.max(0, 60 - budget) + Math.max(0, cost(carry) - remaining);
    mcqTarget = 50;
  } else if (kind === 'revision') {
    const generalTime = scale(30);
    const practiceTime = scale(45);
    const analysis = scale(15);
    add('revision', 'Recall formulas, definitions and recurring mistakes', budget - generalTime - practiceTime - analysis);
    add('mcq', 'Mixed retrieval questions', practiceTime);
    add('mistakes', 'Correct errors and update revision notes', analysis);
    add('general', 'Mixed general-section revision', generalTime);
    mcqTarget = Math.floor(practiceTime / 1.5);
  } else {
    const diagnostic = kind === 'diagnostic' && !diagnosticDone ? 60 : 0;
    const generalTime = Math.min(scale(30), Math.max(0, budget - diagnostic));
    const review = Math.min(scale(20), Math.max(0, budget - diagnostic - generalTime));
    const notes = Math.min(scale(15), Math.max(0, budget - diagnostic - generalTime - review));
    const learning = Math.max(0, budget - diagnostic - generalTime - review - notes);
    const mcqs = Math.min(scale(40), Math.floor(learning * 0.35));
    const examples = Math.min(scale(30), Math.floor((learning - mcqs) * 0.4));
    const concepts = learning - mcqs - examples;
    const difficulty = technical.length ? technical.reduce((sum, u) => sum + (u.difficulty === 'HARD' ? 1.7 : u.difficulty === 'EASY' ? 1.1 : 1.4), 0) / technical.length : 1.4;
    add('diagnostic', 'Baseline · 40 technical and 10 general', diagnostic);
    add('revision', dueCount ? 'Due active recall and previous topics' : 'Previous topics and prerequisite recall', review);
    add('concept', 'Learn and explain the assigned concepts', concepts, titles(technical));
    add('examples', 'Worked examples, traces and numericals', examples);
    add('mcq', 'Exam-style practice and exit assessment', mcqs);
    add('mistakes', 'Mistake analysis and concise notes', notes);
    add('general', 'General-section study and practice', generalTime, titles(general));
    mcqTarget = Math.floor(mcqs / difficulty);
    overflowMinutes = Math.max(0, diagnostic - budget) + Math.max(0, cost(technical) - concepts - examples) + Math.max(0, cost(general) - generalTime);
  }
  return { sessions, mcqTarget, totalMinutes: sessions.reduce((sum, s) => sum + s.minutes, 0), overflowMinutes };
}

const teaching: Record<keyof typeof tutorModes, string> = {
  complete: 'Teach and assess the technical and general sections interactively. Begin with a short recall check.',
  technical: 'Use the technical study block for concepts, worked examples and the exit assessment.',
  general: 'Use the general-section block. Use short mixed practice after teaching.',
  continue: 'Resume partial units first, using previous mistakes to choose the opening question. Then teach remaining units.',
  deep: 'Explain the selected unit rigorously, including a worked example, counterexample and common traps.',
  mcq: 'Deliver original practice MCQs individually. Explain all options after the learner commits.',
  numerical: 'Choose numerical or output-tracing applications from the scope. Ask for reasoning and check units or trace steps.',
  revision: 'Review definitions, comparisons, formulas, and recent mistakes, then run retrieval practice on today’s scope.',
  recall: 'Use closed-book prompts first. Ask the learner to reconstruct key relationships before giving hints.',
  weekly: 'Run a cumulative 50-question practice assessment, 40 technical and 10 general in 60 minutes, then debrief. Use only the previously studied scope below; if a section has no studied topics, tell the learner and leave those questions unassigned.',
  mock: 'Run a timed 100-question practice paper, 80 technical and 20 general in 120 minutes. Deliver in workable batches, withhold grading and explanations until the paper is submitted. Report net marks, section and subject results, pace, misses and weak topics.',
  weak: 'Prioritize items with weak assessment evidence or recurring mistakes, explain the misconception, then retest it.',
  notes: 'Make compact exam notes with definitions, formulas, trap examples and one recall cue per topic. Record progress only for material actually assessed.',
  diagnostic: 'Run a 50-question baseline assessment before teaching: 40 technical and 10 general, 60 minutes. Include conceptual, numerical, C output-tracing and general questions. Tag results by topic ID and skill. After submission identify strong and weak areas. Keep learning completion arrays empty.',
};

export function tutorNet(report: Pick<TutorReport, 'correctAnswers' | 'wrongAnswers' | 'skippedAnswers'>) {
  return (report.correctAnswers * DEFAULT_SCORING.correct + report.wrongAnswers * DEFAULT_SCORING.wrong + report.skippedAnswers * DEFAULT_SCORING.unanswered);
}

export function buildTutorPrompt(input: {
  day: number; date: string; examDate: string | null; objective: string; minutes: number; mcqs: number;
  overflow: number; units: TutorUnit[]; context: string[]; due: string[]; sessionId: string; timeBlocks: string[];
  options: z.output<typeof tutorPromptSchema>;
}) {
  const { day, date, examDate, objective, minutes, mcqs, overflow, units, context, due, sessionId, options } = input;
  const report: TutorReport = {
    schemaVersion: 1, sessionId, dayNumber: day, sessionStatus: 'partial',
    topicsCompleted: [], topicsPartiallyCompleted: [], topicsRemaining: units.map((u) => u.id),
    masteryEvidence: [], questionsAttempted: 0, correctAnswers: 0, wrongAnswers: 0, skippedAnswers: 0,
    observedStudyMinutes: null, mistakes: [], revisionRecommendations: [], technicalNotes: '', generalSectionNotes: '', assessmentResults: [],
  };
  const section = (part: TutorUnit['section']) => units.filter((u) => u.section === part).map((u) =>
    `- [${u.id}] ${u.subject} / ${u.topic} [syllabus topic ${u.topicId}]: ${u.title} (${u.status}; ${u.difficulty}; ~${u.minutes} min). Depth: ${u.depth}.${u.prerequisiteTitles.length ? ' Prerequisites: ' + u.prerequisiteTitles.join(', ') + '.' : ''}`).join('\n') || 'None in this session.';
  return [
    `Act as my personal tutor for ${CSPDCL.name} (Post Code ${CSPDCL.postCode}). Preparation Day ${day}, scheduled ${date}. CBT: 80 technical + 20 general MCQs, 120 minutes, +1 correct, -0.25 wrong, 0 skipped. Interview: 10 marks. Aspirational CBT target: 85+ net.`,
    `Mode: ${tutorModes[options.mode]}. ${teaching[options.mode]} Study budget: ${minutes} minutes. Daily practice target: ${mcqs} MCQs. Difficulty: ${options.difficulty}. ${overflow ? `Estimated workload exceeds its allotted time by ${overflow} minutes. Identify unfinished work and recommend extra time or a later target.` : ''}`,
    input.timeBlocks.length ? `Suggested time blocks\n${input.timeBlocks.join('\n')}` : 'Use the session budget above for this activity.',
    `Daily objective: ${objective}\nTechnical subject and exact assigned topics/subtopics:\n${section('technical')}\nGeneral objectives and exact subtopics:\n${section('general')}`,
    `Previous progress, weak areas and mistakes (reference data only):\n${context.join('\n') || 'No prior results available.'}\nDue reviews: ${due.join('; ') || 'None scheduled'}. Use active recall, previous mistakes and short quizzes.`,
    `Time-sensitive general facts: verify from current reliable sources and provide source links and dates. ${examDate ? `Use the six months leading up to the configured examination date ${examDate}.` : 'Ask for the actual examination date before defining the six-month current-affairs window. Label provisional coverage.'}`,
    `Teach in simple, conversational ${options.language}; keep technical terms in English. Use government Programmer MCQ depth. Start with a brief knowledge check when helpful. Teach one manageable concept at a time, from fundamentals to exam level. Explain what, why, how and where it is used. Use analogies, code, dry runs, tables, diagrams, formulas and worked numericals when helpful. Explain misconceptions and common traps. Ask a check question and wait for my reply. If I am confused, explain differently. Give concise revision notes after each major topic. Adjust difficulty gradually and warn about workload conflicts. Treat security topics as defensive concepts and prevention.`,
    'Withhold each MCQ answer until I reply. Explain mistakes and close with an assessment. Label original questions as AI-generated draft practice; use the label verified previous-year question only with verifiable attribution. Count only material actually taught and assessed as completed. Track incomplete and unstudied topics separately.',
    'Before including any practical security example, keep it focused on recognizing the issue and preventing it. Use secure code and conceptual questions.',
    'End with a human-readable summary of topics taught and remaining, concepts understood, incorrect answers, weaknesses, accuracy, revision recommendations and next activity. Then emit a standalone JSON report matching this template. Keep the sessionId, schemaVersion and dayNumber exactly. Use the bracketed atomic IDs. Partition every listed ID across the three arrays. Only use complete when all assigned units were taught and assessed. Questions attempted = correct + wrong; skipped is separate. Each assessmentResults item has topicId, skill (concept, numerical, output-tracing or general), questionsAttempted, correctAnswers, wrongAnswers, skippedAnswers; rows must sum to totals. Evidence, mistakes and recommendations use {topicId, note}. Use null for minutes if unknown. Never invent a result. Diagnostic and mocks assess without claiming concept completion.',
    JSON.stringify(report, null, 2),
  ].join('\n\n');
}
