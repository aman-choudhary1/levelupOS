import { createHmac } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  addDays, buildTutorPrompt, dateOnly, toDbDate, toLocalDate, tutorDayBreakdown, tutorNet, tutorReportSchema,
  type TutorReport, type TutorUnit, type tutorPromptSchema,
} from '@levelup/shared';
import type { z } from 'zod';
import { prisma, type Tx } from '../db.js';
import { env } from '../env.js';
import { badRequest, conflict, notFound } from '../lib/http.js';
import { getSettings } from './common.js';
import { examRoadmap, recomputeMastery } from './examplan.js';
import type { Snapshot } from './exam.js';
import { applyTopicStatus } from './learning.js';
import { readCurriculum } from './seed.js';

type Options = z.output<typeof tutorPromptSchema>;
const curriculum = readCurriculum();
const unitById = new Map(curriculum.units.map((unit) => [unit.id, unit]));
const baselineByDay = new Map(curriculum.plan.days.map((day) => [day.day, day]));
const unitsByTopic = new Map(curriculum.syllabus.subjects.flatMap((s) => s.topics.map((topic) =>
  [topic.key, curriculum.units.filter((unit) => unit.topicId === topic.key)] as const)));

function assessmentScope(units: TutorUnit[], technical: number, general: number, rotation: number) {
  return (['technical', 'general'] as const).flatMap((section) => {
    const eligible = units.filter((unit) => unit.section === section);
    const subjects = [...new Set(eligible.map((unit) => unit.subject))];
    const groups = subjects.map((subject) => {
      const group = eligible.filter((unit) => unit.subject === subject);
      if (!rotation) group.sort((a, b) =>
        Number(/tracing|numerical|calculation|subnetting/i.test(b.title)) - Number(/tracing|numerical|calculation|subnetting/i.test(a.title)));
      const offset = rotation % group.length;
      return [...group.slice(offset), ...group.slice(0, offset)];
    });
    const selected: TutorUnit[] = [];
    const cap = section === 'technical' ? technical : general;
    for (let index = 0; selected.length < Math.min(eligible.length, cap); index++) {
      for (const group of groups) if (group[index] && selected.length < cap) selected.push(group[index]);
    }
    return selected;
  });
}

export const tutorSessionLabel = (number: number) => `CSPDCL preparation · Day ${number}`;
type History = { report: unknown; mode: string; createdAt: Date; importedAt: Date | null };

function historyProgress(history: History[]) {
  const reports = history.flatMap((row) => {
    const parsed = tutorReportSchema.safeParse(row.report);
    return parsed.success ? [{ ...row, data: parsed.data }] : [];
  });
  const complete = new Set(reports.flatMap((r) => r.data.topicsCompleted));
  const partial = new Set(reports.flatMap((r) => r.data.topicsPartiallyCompleted));
  const diagnostic = reports.find((r) => r.mode === 'diagnostic' && r.data.questionsAttempted + r.data.skippedAnswers === 50);
  return { reports, complete, partial, diagnostic };
}

async function getHistory(tx: Tx, ownerId: string) {
  return historyProgress(await tx.examTutorSession.findMany({
    where: { ownerId, importedAt: { not: null } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: { report: true, mode: true, createdAt: true, importedAt: true },
  }));
}

export async function tutorWorkspace(ownerId: string, tz: string, budget: number, selectedDay?: number) {
  const roadmap = await examRoadmap(ownerId);
  await recomputeMastery(ownerId, tz);
  const today = toLocalDate(new Date(), tz);
  const [days, topics, revisions, history, { preferences }, attempts, sessions] = await Promise.all([
    prisma.planDay.findMany({ where: { roadmapId: roadmap.id }, orderBy: { dayNumber: 'asc' }, include: { topics: true } }),
    prisma.topic.findMany({
      where: { subject: { roadmapId: roadmap.id }, archivedAt: null, seedKey: { not: null } },
      select: {
        id: true, seedKey: true, status: true, depth: true, officiallyVerified: true, mastery: true, masteryAccuracy: true, masteryAnswered: true,
        subject: { select: { seedKey: true } },
        difficulty: true, resources: { where: { archivedAt: null }, select: { title: true, url: true }, orderBy: { title: 'asc' } },
        prerequisites: { select: { prerequisite: { select: { title: true } } } },
      },
    }),
    prisma.revision.findMany({
      where: { ownerId, completedAt: null, dueDate: { lte: toDbDate(today) }, topic: { archivedAt: null, subject: { roadmapId: roadmap.id } } },
      select: { id: true, dueDate: true, topic: { select: { seedKey: true, title: true, mastery: true } } }, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    }),
    getHistory(prisma, ownerId),
    getSettings(ownerId),
    prisma.testAttempt.findMany({ where: { ownerId, status: 'SUBMITTED', test: { type: { in: ['DIAGNOSTIC', 'FULL_MOCK'] } } },
      orderBy: { submittedAt: 'desc' }, select: { id: true, scoreQuarters: true, maxScore: true, test: { select: { type: true } } } }),
    prisma.studySession.findMany({ where: { ownerId, status: 'FINISHED', label: { startsWith: 'CSPDCL preparation · Day ' } }, select: { label: true, activeSeconds: true, startedAt: true } }),
  ]);
  const day = selectedDay === undefined
    ? days.find((d) => dateOnly(d.date) === today && d.status === 'PENDING')
      ?? (preferences.examRestDates.includes(today) ? days.find((d) => dateOnly(d.date)! > today && d.status === 'PENDING')
        : days.find((d) => dateOnly(d.date)! < today && d.status === 'PENDING'))
      ?? days.find((d) => d.status === 'PENDING') ?? days.at(-1)
    : days.find((d) => d.dayNumber === selectedDay);
  if (!day) throw notFound('Study day');
  const baseline = baselineByDay.get(day.dayNumber);
  if (!baseline) throw notFound('Curriculum day');
  const byKey = new Map(topics.map((t) => [t.seedKey, t]));
  const keyById = new Map(topics.map((t) => [t.id, t.seedKey]));
  const diagnosticBySubject = new Map<string, { attempted: number; correct: number }>();
  const record = (subject: string | null | undefined, attempted: number, correct: number) => {
    if (!subject) return;
    const prev = diagnosticBySubject.get(subject) ?? { attempted: 0, correct: 0 };
    diagnosticBySubject.set(subject, { attempted: prev.attempted + attempted, correct: prev.correct + correct });
  };
  const nativeId = attempts.find((attempt) => attempt.test.type === 'DIAGNOSTIC')?.id;
  const native = nativeId ? await prisma.testAttempt.findFirst({
    where: { id: nativeId, ownerId },
    select: { snapshot: true, answers: { select: { questionKey: true, selectedOptionKey: true } } },
  }) : null;
  if (native) {
    const subjectByTopicId = new Map(topics.map((topic) => [topic.id, topic.subject.seedKey]));
    const answers = new Map(native.answers.map((answer) => [answer.questionKey, answer.selectedOptionKey]));
    for (const question of (native.snapshot as unknown as Snapshot).questions) {
      const answer = answers.get(question.key);
      if (answer && question.topicId) record(subjectByTopicId.get(question.topicId), 1, Number(answer === question.correctKey));
    }
  }
  for (const row of history.diagnostic?.data.assessmentResults ?? []) {
    const subject = unitById.get(row.topicId)?.subjectId;
    if (!subject) continue;
    record(subject, row.questionsAttempted, row.correctAnswers);
  }
  const units: TutorUnit[] = curriculum.units.map((u) => {
    const t = byKey.get(u.topicId);
    const diagnostic = diagnosticBySubject.get(u.subjectId);
    const accuracy = t && t.masteryAnswered >= 5 ? t.masteryAccuracy : diagnostic && diagnostic.attempted >= 3 ? 100 * diagnostic.correct / diagnostic.attempted : null;
    const minutes = accuracy === null ? u.minutes : accuracy >= 85 ? Math.ceil(u.minutes * 0.7) : accuracy < 60 ? Math.ceil(u.minutes * 1.25) : u.minutes;
    return {
      ...u, minutes, difficulty: t?.difficulty ?? u.difficulty, depth: t?.depth ?? u.depth,
      status: history.complete.has(u.id) ? 'complete' : history.partial.has(u.id) ? 'partial' : 'remaining',
      mastery: t?.mastery ?? 'NOT_STARTED',
      provenance: t?.officiallyVerified ? 'Owner-verified against official detailed syllabus' : u.provenance,
      prerequisiteTitles: t?.prerequisites.map((p) => p.prerequisite.title).sort() ?? [],
      resources: t?.resources ?? [],
    };
  });
  const linked = (role: string) => new Set(day.topics.filter((link) => link.role === role).map((link) => keyById.get(link.topicId)));
  const revisionsToday = linked('revision');
  const movedFrom = new Set(days.filter((d) => d.status === 'SKIPPED' && Array.isArray(d.scheduleHistory) &&
    d.scheduleHistory.some((change) => change && typeof change === 'object' && !Array.isArray(change) && change.intoDay === day.dayNumber))
    .map((d) => d.dayNumber));
  const backlog = units.filter((u) => movedFrom.has(u.day) || day.topics.some((l) =>
    l.role === 'backlog' && l.carriedFromDay === u.day && keyById.get(l.topicId) === u.topicId));
  const assigned = units.filter((u) => u.day === day.dayNumber);
  const focused = units.filter((u) => revisionsToday.has(u.topicId) || baseline.revisionSubjects?.includes(unitById.get(u.id)!.subjectId));
  const unique = (entries: TutorUnit[]) => [...new Map(entries.map((u) => [u.id, u])).values()];
  const lesson = unique([...assigned, ...backlog, ...focused]);
  const actual = sessions.filter((s) => s.label === tutorSessionLabel(day.dayNumber)).reduce((sum, s) => sum + s.activeSeconds, 0);
  const diagnosticDone = Boolean(history.diagnostic) || attempts.some((a) => a.test.type === 'DIAGNOSTIC');
  const examEnded = Boolean(preferences.examDate && preferences.examDate < today);
  const breakdown = tutorDayBreakdown({
    kind: baseline.kind, budget, units: assigned, backlog,
    dueCount: examEnded ? 0 : revisions.length, diagnosticDone,
  });
  const reviewMinutes = breakdown.sessions.filter((s) => s.kind === 'revision').reduce((sum, s) => sum + s.minutes, 0);
  const due = examEnded ? [] : revisions.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() ||
    Number(b.topic?.mastery === 'REVISION_REQUIRED') - Number(a.topic?.mastery === 'REVISION_REQUIRED')).slice(0, Math.floor(reviewMinutes / 5));
  const imported = history.reports.filter((r) => r.data.dayNumber === day.dayNumber);
  const dayReports = imported.map((r) => ({
    id: r.data.sessionId, mode: r.mode, date: dateOnly(r.importedAt),
    correct: r.data.correctAnswers, attempted: r.data.questionsAttempted, skipped: r.data.skippedAnswers,
    notes: [r.data.technicalNotes, r.data.generalSectionNotes].filter(Boolean), mistakes: r.data.mistakes, observedMinutes: r.data.observedStudyMinutes,
  }));
  const dueKeys = new Set(due.map((r) => r.topic?.seedKey));
  const dueUnits = units.filter((u) => dueKeys.has(u.topicId) && (u.status === 'complete' || byKey.get(u.topicId)?.status === 'COMPLETED'));
  const reportedWeak = new Set(history.reports.slice(0, 8).flatMap((r) =>
    r.data.assessmentResults.filter((row) => row.questionsAttempted >= 2 && row.correctAnswers / row.questionsAttempted < 0.6).map((row) => row.topicId)));
  const weak = units.filter((u) => {
    const t = byKey.get(u.topicId);
    const baseline = diagnosticBySubject.get(unitById.get(u.id)!.subjectId);
    return reportedWeak.has(u.id) || u.mastery === 'REVISION_REQUIRED' || (t && t.masteryAnswered >= 3 && (t.masteryAccuracy ?? 100) < 60)
      || (baseline && baseline.attempted >= 3 && baseline.correct / baseline.attempted < 0.6);
  });
  const practiced = new Set(history.reports.filter((r) => r.mode !== 'diagnostic').flatMap((r) => r.data.assessmentResults.filter((row) => row.questionsAttempted > 0).map((row) => row.topicId)));
  const cumulative = units.filter((u) => u.day < day.dayNumber && (u.status !== 'remaining' || practiced.has(u.id) ||
    ['COMPLETED', 'MASTERED'].includes(byKey.get(u.topicId)?.status ?? '') ||
    days.some((d) => d.dayNumber === u.day && d.status === 'DONE' && d.topics.some((link) => keyById.get(link.topicId) === u.topicId))));
  const weekStart = addDays(today, -6);
  const weekly = history.reports.filter((r) => r.importedAt && toLocalDate(r.importedAt, tz) >= weekStart);
  const diagnosticSkills = ['concept', 'numerical', 'output-tracing', 'general'].flatMap((skill) => {
    const rows = history.diagnostic?.data.assessmentResults.filter((row) => row.skill === skill) ?? [];
    return rows.length ? [{ skill, attempted: rows.reduce((sum, row) => sum + row.questionsAttempted, 0), correct: rows.reduce((sum, row) => sum + row.correctAnswers, 0) }] : [];
  });
  const subjectCoverage = [...new Set(units.map((u) => u.subject))].map((subject) => {
    const subset = units.filter((u) => u.subject === subject);
    return { subject, completed: subset.filter((u) => u.status === 'complete').length, total: subset.length };
  });
  const mistakes = await prisma.mistake.findMany({
    where: { ownerId, resolvedAt: null, topicId: { in: topics.map((t) => t.id) } }, orderBy: { createdAt: 'desc' },
    select: { topicId: true, title: true, explanation: true, note: true }, take: 35,
  });
  return {
    workspace: {
      day: { number: day.dayNumber, id: day.id, date: dateOnly(day.date)!, title: day.title, objective: day.objective ?? baseline.objective, kind: baseline.kind, status: day.status, notes: day.notes,
        scheduleHistory: Array.isArray(day.scheduleHistory) ? day.scheduleHistory : [] },
      days: days.map((d) => ({ number: d.dayNumber, date: dateOnly(d.date)!, title: d.title, status: d.status })),
      lesson, due: due.map((r) => ({ id: r.id, title: r.topic?.title ?? '', date: dateOnly(r.dueDate)! })),
      pendingReviews: revisions.length, breakdown, actualMinutes: Math.round(actual / 60), examDate: preferences.examDate, diagnosticDone, today, budget, dayReports,
      restToday: preferences.examRestDates.includes(today),
      analytics: {
        completedDays: days.filter((d) => d.status === 'DONE').length,
        remainingDays: days.filter((d) => d.status === 'PENDING').length,
        coveredUnits: units.filter((u) => u.status === 'complete').length, totalUnits: units.length, subjectCoverage,
        masteredTopics: topics.filter((t) => t.mastery === 'MASTERED').length, totalTopics: topics.length,
        totalMinutes: Math.round(sessions.reduce((sum, s) => sum + s.activeSeconds, 0) / 60),
        weekStudyDays: new Set(sessions.map((s) => toLocalDate(s.startedAt, tz)).filter((date) => date >= weekStart)).size,
        weekAttempted: weekly.reduce((sum, r) => sum + r.data.questionsAttempted, 0),
        weekCorrect: weekly.reduce((sum, r) => sum + r.data.correctAnswers, 0),
        weakTopics: [...new Set(weak.map((u) => u.topic))].slice(0, 8),
        diagnosticSkills,
        diagnosticSubjects: [...diagnosticBySubject].map(([key, result]) => ({
          subject: curriculum.syllabus.subjects.find((s) => s.key === key)?.title ?? key, ...result,
        })),
        practiced: history.reports.reduce((sum, r) => sum + r.data.questionsAttempted, 0),
        correct: history.reports.reduce((sum, r) => sum + r.data.correctAnswers, 0),
        backlog: units.filter((u) => u.status !== 'complete' && days.some((d) => d.dayNumber === u.day && dateOnly(d.date)! < today && d.status !== 'DONE')).length,
        mockScores: attempts.filter((a) => a.test.type === 'FULL_MOCK').map((a) => ({ id: a.id, score: (a.scoreQuarters ?? 0) / 4 })),
        practiceMockScores: history.reports.filter((r) => r.mode === 'mock' && r.data.questionsAttempted + r.data.skippedAnswers === 100).map((r) => tutorNet(r.data)),
      },
    },
    units, cumulative, dueUnits, weak, history, mistakes, keyById, day, baseline, unique,
  };
}

export async function createTutorPrompt(ownerId: string, tz: string, budget: number, dayNumber: number, options: Options) {
  const state = await tutorWorkspace(ownerId, tz, budget, dayNumber);
  const { workspace: w, units, weak, dueUnits, cumulative, unique } = state;
  const scoped = (() => {
    switch (options.mode) {
      case 'technical': return w.lesson.filter((u) => u.section === 'technical');
      case 'general': return w.lesson.filter((u) => u.section === 'general');
      case 'continue': return w.lesson.filter((u) => u.status !== 'complete').sort((a, b) => Number(b.status === 'partial') - Number(a.status === 'partial'));
      case 'deep': return w.lesson.filter((u) => u.id === options.unitId);
      case 'recall': return dueUnits.length ? dueUnits : w.lesson;
      case 'weekly': return assessmentScope(cumulative, 40, 10, dayNumber);
      case 'weak': return weak.length ? weak : w.lesson;
      case 'mock': return assessmentScope(units, 80, 20, dayNumber);
      case 'diagnostic': return assessmentScope(units, 40, 10, 0);
      case 'complete': return state.baseline.kind === 'checkpoint' ? unique([...w.lesson, ...cumulative]) : w.lesson;
      default: return w.lesson;
    }
  })();
  if (!scoped.length) throw badRequest('No matching syllabus units for this prompt. Choose another mode or study day.');
  const ids = new Set(scoped.map((u) => u.id));
  const keys = new Set(scoped.map((u) => u.topicId));
  const context = [
    ...state.history.reports.filter((r) => r.data.dayNumber <= dayNumber).slice(0, 3).map((r) => {
      const completed = r.data.topicsCompleted.map((id) => unitById.get(id)?.title).filter(Boolean).slice(0, 6);
      return `Day ${r.data.dayNumber} ${r.mode} practice · ${r.data.correctAnswers}/${r.data.questionsAttempted} correct${completed.length ? ' · completed ' + completed.join(', ') : ''}`;
    }),
    ...state.history.reports.flatMap((r) => r.data.mistakes).filter((m) => ids.has(m.topicId)).slice(0, 6)
      .map((m) => `Earlier tutor practice, ${unitById.get(m.topicId)?.title}: ${m.note}`),
    ...state.history.reports.flatMap((r) => r.data.assessmentResults).filter((a) => ids.has(a.topicId) && a.questionsAttempted > 0).slice(0, 8)
      .map((a) => `${unitById.get(a.topicId)?.title}: ${a.correctAnswers}/${a.questionsAttempted} in ${a.skill} practice`),
    ...state.mistakes.filter((m) => m.topicId && keys.has(state.keyById.get(m.topicId) ?? '')).slice(0, 6)
      .map((m) => `Notebook: ${m.title}. ${m.note ?? m.explanation ?? ''}`),
    ...state.history.reports.flatMap((r) => r.data.revisionRecommendations).filter((r) => ids.has(r.topicId)).slice(0, 6)
      .map((r) => `Revision recommendation for ${unitById.get(r.topicId)?.title}: ${r.note}`),
    ...scoped.filter((u) => u.mastery === 'REVISION_REQUIRED').slice(0, 8).map((u) => `Needs revision: ${u.title}`),
  ];
  const fixed = options.mode === 'mock' ? { minutes: 120, mcqs: 100 } : ['diagnostic', 'weekly'].includes(options.mode) ? { minutes: 60, mcqs: 50 } : null;
  const general = w.breakdown.sessions.find((s) => s.kind === 'general')?.minutes ?? Math.floor(budget / 7);
  const session = await prisma.examTutorSession.create({
    data: { ownerId, planDayId: w.day.id, mode: options.mode, unitIds: [...ids] },
  });
  return { sessionId: session.id, prompt: buildTutorPrompt({
    day: dayNumber, date: w.day.date, examDate: w.examDate, objective: w.day.objective,
    minutes: fixed?.minutes ?? (options.mode === 'general' ? general : options.mode === 'technical' ? budget - general : budget),
    mcqs: fixed?.mcqs ?? w.breakdown.mcqTarget, overflow: fixed ? Math.max(0, fixed.minutes - budget) : w.breakdown.overflowMinutes,
    units: scoped, context, due: w.due.map((r) => `${r.title} (${r.date})`), sessionId: session.id, options,
    timeBlocks: fixed ? [] : w.breakdown.sessions.filter((s) =>
      options.mode === 'general' ? s.kind === 'general' : options.mode === 'technical' ? s.kind !== 'general' : true)
      .map((s) => `${s.minutes} minutes · ${s.title}`),
  }) };
}

export async function importTutorReport(ownerId: string, tz: string, report: TutorReport, confirmation?: string) {
  const digest = createHmac('sha256', env.SESSION_SECRET).update(`exam-tutor-import:${ownerId}:`).update(JSON.stringify(report)).digest('hex');
  if (confirmation !== undefined && confirmation !== digest) throw badRequest('Preview this version of the report before confirming');
  const run = async (tx: Tx) => {
    const session = await tx.examTutorSession.findFirst({
      where: { id: report.sessionId, ownerId, day: { roadmap: { ownerId, seedKey: 'cspdcl-programmer' } } },
      include: { day: true },
    });
    if (!session) throw notFound('Tutor session');
    if (session.importedAt) throw conflict('This tutor session has already been imported');
    if (session.day.dayNumber !== report.dayNumber) throw badRequest('Report day does not match the tutor session');
    const ids = new Set(session.unitIds);
    const partition = [...report.topicsCompleted, ...report.topicsPartiallyCompleted, ...report.topicsRemaining];
    const evidenceIds = [...report.masteryEvidence, ...report.mistakes, ...report.revisionRecommendations, ...report.assessmentResults].map((r) => r.topicId);
    if (partition.length !== ids.size || [...partition, ...evidenceIds].some((id) => !ids.has(id) || !unitById.has(id))) throw badRequest('Report contains missing, unknown or out-of-scope atomic IDs');
    const assessmentOnly = ['mock', 'weekly', 'diagnostic'].includes(session.mode);
    if (assessmentOnly) {
      if (report.topicsCompleted.length || report.topicsPartiallyCompleted.length) throw badRequest('Assessment-only reports cannot claim lesson coverage');
      const caps = session.mode === 'mock' ? { technical: 80, general: 20 } : { technical: 40, general: 10 };
      for (const part of ['technical', 'general'] as const) {
        const count = report.assessmentResults.filter((r) => unitById.get(r.topicId)?.section === part)
          .reduce((sum, r) => sum + r.questionsAttempted + r.skippedAnswers, 0);
        if (count > caps[part]) throw badRequest(`Invalid ${part} question count for this assessment`);
      }
    }
    const history = await getHistory(tx, ownerId);
    const changed = new Set([...report.topicsCompleted, ...report.topicsPartiallyCompleted, ...evidenceIds]);
    if (history.reports.some((r) => r.createdAt > session.createdAt &&
      [...r.data.topicsCompleted, ...r.data.topicsPartiallyCompleted, ...r.data.assessmentResults.map((a) => a.topicId)].some((id) => changed.has(id)))) {
      throw conflict('A newer tutor session already recorded progress for these units');
    }
    const completed = report.topicsCompleted.filter((id) => !history.complete.has(id));
    const partial = report.topicsPartiallyCompleted.filter((id) => !history.complete.has(id) && !history.partial.has(id));
    const preview = {
      digest, completed: completed.map((id) => unitById.get(id)!.title), partial: partial.map((id) => unitById.get(id)!.title),
      notes: [report.technicalNotes, report.generalSectionNotes].filter(Boolean), mistakes: report.mistakes.map((m) => m.note),
      attempted: report.questionsAttempted, correct: report.correctAnswers, net: tutorNet(report), observedMinutes: report.observedStudyMinutes,
      saved: confirmation !== undefined,
    };
    if (confirmation === undefined) return preview;
    const now = new Date();
    const saved = await tx.examTutorSession.updateMany({
      where: { id: session.id, ownerId, importedAt: null }, data: { report, importedAt: now },
    });
    if (!saved.count) throw conflict('This tutor session has already been imported');
    const topicKeys = new Set([...completed, ...partial, ...report.mistakes.map((m) => m.topicId)].map((id) => unitById.get(id)!.topicId));
    const topics = await tx.topic.findMany({ where: {
      archivedAt: null, seedKey: { in: [...topicKeys] }, subject: { roadmapId: session.day.roadmapId },
    } });
    const done = new Set([...history.complete, ...completed]);
    for (const topic of topics) {
      const required = unitsByTopic.get(topic.seedKey!) ?? [];
      if (['COMPLETED', 'MASTERED'].includes(topic.status)) continue;
      if (required.length && required.every((u) => done.has(u.id))) await applyTopicStatus(tx, topic, ownerId, 'COMPLETED', tz);
      else if (topic.status === 'NOT_STARTED' && required.some((u) => changed.has(u.id) && (done.has(u.id) || partial.includes(u.id)))) {
        await applyTopicStatus(tx, topic, ownerId, 'LEARNING', tz);
      }
    }
    if (preview.notes.length) await tx.note.create({
      data: { ownerId, title: `CSPDCL tutor notes · Day ${report.dayNumber}`, markdown: preview.notes.join('\n\n'), category: 'Exam', tags: ['chatgpt-practice'] },
    });
    if (report.mistakes.length) await tx.mistake.createMany({ data: report.mistakes.map((m) => {
      const unit = unitById.get(m.topicId)!;
      return { ownerId, source: 'EXAM', topicId: topics.find((t) => t.seedKey === unit.topicId)?.id, title: unit.title, note: m.note };
    }) });
    const planned = curriculum.units.filter((u) => u.day === session.day.dayNumber);
    const scheduledKind = baselineByDay.get(session.day.dayNumber)?.kind;
    const tested = report.questionsAttempted + report.skippedAnswers;
    const fullMock = session.mode === 'mock' && scheduledKind === 'mock' && tested === 100;
    const checkpoint = scheduledKind === 'checkpoint' && ((session.mode === 'weekly' && tested === 50) ||
      history.reports.some((r) => r.mode === 'weekly' && r.data.dayNumber === report.dayNumber && r.data.questionsAttempted + r.data.skippedAnswers === 50));
    const moved = scheduledKind === 'checkpoint' ? await tx.planDay.findMany({
      where: { roadmapId: session.day.roadmapId, status: 'SKIPPED' },
      select: { dayNumber: true, scheduleHistory: true },
    }) : [];
    const carried = new Set(moved.filter((d) => Array.isArray(d.scheduleHistory) && d.scheduleHistory.some((change) =>
      change && typeof change === 'object' && !Array.isArray(change) && change.intoDay === report.dayNumber)).map((d) => d.dayNumber));
    const covered = planned.every((u) => done.has(u.id)) &&
      curriculum.units.filter((u) => carried.has(u.day)).every((u) => done.has(u.id));
    if (fullMock || (checkpoint && covered) || (!assessmentOnly && session.day.phase === 'learning' && planned.length && covered)) {
      await tx.planDay.updateMany({ where: { id: session.day.id, status: 'PENDING' }, data: { status: 'DONE', completedAt: now } });
    }
    return preview;
  };
  if (confirmation === undefined) return run(prisma);
  try {
    return await prisma.$transaction(run, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') throw conflict('Study progress changed concurrently. Preview the report again.');
    throw error;
  }
}

export function tutorAudit(budget: number) {
  const rows = curriculum.units.map((u) => ({
    id: u.id, subject: u.subject, topic: u.topic, subtopic: u.title, day: u.day, minutes: u.minutes, provenance: u.provenance, status: 'Mapped',
  }));
  const overloads = curriculum.plan.days.flatMap((d) => {
    const units: TutorUnit[] = curriculum.units.filter((u) => u.day === d.day).map((u) => ({
      ...u, status: 'remaining', mastery: 'NOT_STARTED', resources: [], prerequisiteTitles: [],
    }));
    const { overflowMinutes } = tutorDayBreakdown({ kind: d.kind, budget, units, backlog: [], dueCount: 0, diagnosticDone: true });
    return overflowMinutes ? [{ day: d.day, minutes: budget + overflowMinutes, budget, excess: overflowMinutes }] : [];
  });
  return { source: curriculum.syllabus.source, rows, missing: [], overloads, budget };
}
