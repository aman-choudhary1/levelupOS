import { courseView } from './course.js';
/**
 * Mission control: exam and interview readiness, a marks estimate from your own answers,
 * and a ranked list of "next best actions" built from real records across the app.
 */
import { addDays, daysUntil, examReadiness, interviewReadiness, rankActions, toDbDate, toLocalDate, type NextAction } from '@levelup/shared';
import { prisma } from '../db.js';
import { getSettings } from './common.js';
import { examRoadmap, subjectPerformance } from './examplan.js';
import { studyMinutesByDay } from './metrics.js';

/** Mistakes are due for review when their date has come, or (never reviewed) once they are a day old. */
export function mistakesDueWhere(ownerId: string, today: string, startOfToday: Date) {
  return {
    ownerId,
    resolvedAt: null,
    OR: [{ nextReviewDate: { lte: toDbDate(today) } }, { nextReviewDate: null, createdAt: { lt: startOfToday } }],
  };
}

export async function readiness(ownerId: string, tz: string, startOfToday: Date) {
  const today = toLocalDate(new Date(), tz);
  const { preferences } = await getSettings(ownerId);
  const rm = await examRoadmap(ownerId).catch(() => null);

  const [perf, planDays, mocks, minutes, speakingDays, overdueRevisions, mistakesDue, dsa, english, englishScores, sd, projects, interviews, phrasesDue] = await Promise.all([
    rm ? subjectPerformance(ownerId, tz) : Promise.resolve([]),
    rm ? prisma.planDay.findMany({ where: { roadmapId: rm.id }, select: { id: true, dayNumber: true, date: true, status: true, title: true, phase: true }, orderBy: { dayNumber: 'asc' } }) : Promise.resolve([]),
    prisma.testAttempt.findMany({ where: { ownerId, status: 'SUBMITTED', test: { type: 'FULL_MOCK' } }, orderBy: { submittedAt: 'asc' }, select: { scoreQuarters: true, maxScore: true } }),
    studyMinutesByDay(ownerId, addDays(today, -13), today, tz),
    prisma.speakingAttempt.findMany({ where: { ownerId, createdAt: { gte: new Date(Date.now() - 15 * 864e5) } }, select: { createdAt: true } }),
    prisma.revision.count({ where: { ownerId, completedAt: null, dueDate: { lte: toDbDate(today) } } }),
    prisma.mistake.count({ where: mistakesDueWhere(ownerId, today, startOfToday) }),
    prisma.dsaProblem.findMany({ where: { ownerId, archivedAt: null }, select: { id: true, title: true, status: true, sheetSection: true, sheetOrder: true, difficulty: true, attempts: {orderBy:{attemptedAt:'desc'},take:1,select:{result:true,usedHint:true}} }, orderBy: [{ sheetOrder: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] }),
    prisma.englishQuestion.findMany({ where: { ownerId, archivedAt: null }, select: { category: true, ready: true } }),
    prisma.speakingAttempt.findMany({ where: { ownerId }, orderBy: { createdAt: 'desc' }, take: 40, select: { score: true, createdAt: true, wpm: true, rating: true } }),
    prisma.topic.groupBy({ by: ['status'], where: { archivedAt: null, subject: { roadmap: { ownerId, kind: 'SYSTEM_DESIGN' } } }, _count: { _all: true } }),
    prisma.project.findMany({ where: { ownerId, status: { in: ['ACTIVE', 'COMPLETED'] } }, select: { notesLinked: {where:{ownerId, archivedAt:null,category:'Growth lab',tags:{has:'portfolio'}},take:1,select:{id:true}} } }),
    prisma.interviewRound.findMany({
      where: { job: { ownerId, archivedAt: null }, outcome: 'PENDING', scheduledAt: { gte: new Date(), lte: new Date(Date.now() + 8 * 864e5) } },
      select: { id: true, name: true, scheduledAt: true, job: { select: { id: true, company: true, role: true } } },
      orderBy: { scheduledAt: 'asc' },
    }),
    prisma.englishPhrase.count({ where: { ownerId, archivedAt: null, dueDate: { lte: toDbDate(today) } } }),
  ]);

  /* ── exam ── */
  const answered = perf.reduce((s, p) => s + p.answered, 0);
  const correct = perf.reduce((s, p) => s + Math.round(((p.accuracy ?? 0) / 100) * p.answered), 0);
  const mastery = perf.reduce<Record<string, number>>((acc, p) => {
    for (const [k, n] of Object.entries(p.mastery)) acc[k] = (acc[k] ?? 0) + n;
    return acc;
  }, {});
  const studyDays = new Set([...minutes.days.filter((d) => d.minutes > 0).map((d) => d.date), ...speakingDays.map((s) => toLocalDate(s.createdAt, tz))].filter((d) => d >= addDays(today, -13)));
  const learningAndCheckpoint = planDays.filter((d) => d.status !== 'SKIPPED');
  const exam = examReadiness({
    mastery,
    planDaysTotal: learningAndCheckpoint.length,
    planDaysDone: planDays.filter((d) => d.status === 'DONE').length,
    planDaysDue: planDays.filter((d) => d.status !== 'SKIPPED' && toLocalDate(d.date, 'UTC') <= today).length,
    answered,
    correct,
    mockPercents: mocks.map((m) => (m.maxScore ? Math.max(0, ((m.scoreQuarters ?? 0) / 4 / m.maxScore) * 100) : 0)),
    studyDaysLast14: studyDays.size,
    overdueRevisions,
  });
  const examDate = preferences.examDate ?? null;
  const subjects = perf
    .filter((p) => p.topics > 0)
    .map((p) => ({ id: p.subjectId, title: p.title, accuracy: p.accuracy, answered: p.answered, masteredPercent: p.masteredPercent, netPerQuestion: p.netPerQuestion }))
    // Weakest first: low accuracy (or untested) and little mastery.
    .sort((a, b) => (a.accuracy ?? 40) + a.masteredPercent - ((b.accuracy ?? 40) + b.masteredPercent));

  /* ── interview ── */
  const sections = new Map<string, { total: number; solved: number }>();
  for (const p of dsa) {
    const k = p.sheetSection ?? 'Other';
    const s = sections.get(k) ?? { total: 0, solved: 0 };
    s.total++;
    if (p.status === 'SOLVED' || p.status === 'MASTERED') s.solved++;
    sections.set(k, s);
  }
  const core = english.filter((q) => ['intro', 'hr', 'behavioral'].includes(q.category));
  const scored = englishScores.filter((a) => a.wpm > 0 || a.rating).slice(0, 10);
  const sdTotal = sd.reduce((s, g) => s + g._count._all, 0);
  const sdDone = sd.filter((g) => g.status === 'COMPLETED' || g.status === 'MASTERED').reduce((s, g) => s + g._count._all, 0);
  const interview = interviewReadiness({
    dsaTotal: dsa.length,
    dsaSolved: dsa.filter((p) => p.status === 'SOLVED' || p.status === 'MASTERED').length,
    dsaSections: [...sections.values()],
    englishReady: english.filter((q) => q.ready).length,
    englishTotal: english.length,
    englishAvgScore: scored.length ? Math.round(scored.reduce((s, a) => s + a.score, 0) / scored.length) : null,
    englishCoreReady: core.filter((q) => q.ready).length,
    englishCoreTotal: core.length,
    sdTopicsDone: sdDone,
    sdTopicsTotal: sdTotal,
    projectsActiveOrDone: projects.length,
    documentedProjects: projects.filter(p=>p.notesLinked.length).length,
    independentSolves: dsa.filter(p => p.attempts[0]?.result === 'SOLVED' && !p.attempts[0].usedHint).length,
  });

  /* ── next best actions ── */
  const actions: NextAction[] = [];
  const growth = preferences.growth;
  if (growth?.goal && growth.mode !== 'Exam') actions.push({key:'growth',title:'Practise '+growth.goal,why:'Your current learning goal',href:'/growth?tab=practice',minutes:25,priority:growth.mode==='Balanced'?81:94});
  for (const iv of interviews) {
    const d = daysUntil(today, toLocalDate(iv.scheduledAt!, tz));
    actions.push({ key: `iv-${iv.id}`, title: `Prepare for ${iv.job.company} — ${iv.name}`, why: d <= 0 ? 'Interview is today' : `Interview in ${d} day${d > 1 ? 's' : ''}: run a mock interview and review your STAR answers`, href: `/jobs?open=${iv.job.id}`, minutes: 45, priority: 100 - d });
  }
  if (exam.behindDays > 0) actions.push({ key: 'behind', title: `You are ${exam.behindDays} plan day${exam.behindDays > 1 ? 's' : ''} behind`, why: 'Reschedule so missed topics move into checkpoint days — completed days stay as they are', href: '/exam?tab=plan', minutes: 2, priority: 92 });
  if (overdueRevisions) actions.push({ key: 'rev', title: `${overdueRevisions} revision${overdueRevisions > 1 ? 's' : ''} due`, why: 'Spaced reviews are cheapest on the day they are due', href: '/revisions', minutes: Math.min(40, overdueRevisions * 5), priority: 90 });
  if (mistakesDue) actions.push({ key: 'mistakes', title: `Review ${mistakesDue} past mistake${mistakesDue > 1 ? 's' : ''}`, why: 'Stop repeating the same errors — reveal, recall, grade yourself', href: '/revisions?tab=mistakes', minutes: Math.min(30, mistakesDue * 3), priority: 86 });
  const todayDay = planDays.find((d) => toLocalDate(d.date, 'UTC') === today && d.status === 'PENDING');
  if (todayDay) actions.push({ key: 'plan-day', title: `CSPDCL Day ${todayDay.dayNumber}: ${todayDay.title}`, why: "Today's planned study session", href: `/exam?tab=plan#plan-day-${todayDay.dayNumber}`, minutes: 60, priority: 84 });
  const weak = subjects.find((s) => s.answered >= 10 && (s.accuracy ?? 100) < 60);
  if (weak) actions.push({ key: `weak-${weak.id}`, title: `Strengthen ${weak.title}`, why: `Accuracy ${weak.accuracy}% — revise mistakes, then take a subject test`, href: '/exam?tab=tests', minutes: 45, priority: 74 });
  if (!mocks.length && planDays.filter((d) => d.status === 'DONE').length >= 20) actions.push({ key: 'mock', title: 'Take your first full mock (100 Q · 120 min)', why: 'Mocks build exam stamina and show real readiness', href: '/exam?tab=tests', minutes: 120, priority: 60 });
  const nextDsa = dsa.find((p) => p.status === 'ATTEMPTED') ?? dsa.find((p) => p.status === 'NOT_STARTED');
  if (nextDsa) actions.push({ key: `dsa-${nextDsa.id}`, title: `DSA: ${nextDsa.title}`, why: nextDsa.sheetSection ? `Next in your sheet · ${nextDsa.sheetSection}` : 'Keep the daily DSA habit', href: `/dsa?open=${nextDsa.id}`, minutes: nextDsa.difficulty === 'HARD' ? 60 : 40, priority: 66 });
  const spokeToday = speakingDays.some((s) => toLocalDate(s.createdAt, tz) === today);
  if (english.length && !spokeToday) actions.push({ key: 'english', title: 'Answer one interview question out loud', why: 'Daily speaking builds confidence faster than reading', href: '/english', minutes: 10, priority: 62 });
  const coreLeft = core.filter((q) => !q.ready).length;
  if (coreLeft) actions.push({ key: 'english-bank', title: `Prepare ${Math.min(2, coreLeft)} intro/HR answer${coreLeft > 1 ? 's' : ''}`, why: `${coreLeft} core answers not ready yet`, href: '/english?tab=bank', minutes: 20, priority: 52 });
  const course = await prisma.roadmap.findUnique({ where: { ownerId_seedKey: { ownerId, seedKey: 'aiefs' } }, select: { id: true, status: true } });
  if (course && course.status !== 'ARCHIVED') {
    const view=await courseView(ownerId,tz);
    const lesson=view.installed?view.next:null;
    if (lesson) actions.push({ key: 'ai-course', title: 'AI course: '+lesson.title, why: 'Continue your selected AI path', href: '/ai-course?lesson='+lesson.id, minutes: Math.min(120, lesson.minutes ?? 60), priority: view.installed && ['developer','deep'].includes(view.meta.path)?83:50 });
  }
  if (phrasesDue) actions.push({ key: 'phrases', title: `${phrasesDue} English phrase card${phrasesDue > 1 ? 's' : ''}`, why: '2-minute recall', href: '/english?tab=phrases', minutes: 3, priority: 48 });

  return {
    today,
    exam: { ...exam, examDate, daysToExam: examDate ? daysUntil(today, examDate) : null, answered, subjects: subjects.slice(0, 5) },
    interview: { ...interview, upcoming: interviews.map((i) => ({ id: i.id, company: i.job.company, role: i.job.role, name: i.name, at: i.scheduledAt })) },
    actions: rankActions(actions, 8),
    counts: { overdueRevisions, mistakesDue },
  };
}
