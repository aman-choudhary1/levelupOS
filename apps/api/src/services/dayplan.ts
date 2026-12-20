import { courseView } from './course.js';
/**
 * Gathers real data (exam plan, revisions, tasks, playlists, DSA, interviews, focus history)
 * and turns it into a time-blocked day using the pure planner in @levelup/shared.
 */
import type { Prisma, Priority, TaskCategory } from '@prisma/client';
import {
  addDays,
  buildDayPlan, capacity, growthSchema, fitDay, knowledge,
  dateOnly,
  energyProfile,
  fromClock,
  localRange,
  startOfLocalDay,
  toDbDate,
  toLocalDate,
  type BusyBlock,
  type PlanItem,
} from '@levelup/shared';
import { prisma } from '../db.js';
import { getSettings } from './common.js';
import { EXAM_ROADMAP_KEY } from './exam.js';
import { examPlanView } from './examplan.js';


const PRIORITY_SCORE: Record<Priority, number> = { URGENT: 95, HIGH: 88, MEDIUM: 65, LOW: 40 };
const DEEP_CATEGORIES = new Set<TaskCategory>(['STUDY', 'PRACTICE', 'PROJECT']);

/** Minutes since local midnight for an instant in a timezone. */
export function localMinute(instant: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/** Personal focus curve from the last 30 days of finished sessions. */
export async function loadEnergy(ownerId: string, tz: string) {
  const today = toLocalDate(new Date(), tz);
  const { start, end } = localRange(addDays(today, -29), today, tz);
  const sessions = await prisma.studySession.findMany({
    where: { ownerId, status: 'FINISHED', startedAt: { gte: start, lt: end }, activeSeconds: { gte: 300 } },
    select: { startedAt: true, activeSeconds: true },
  });
  return energyProfile(sessions.map((s) => ({ startMinute: localMinute(s.startedAt, tz), minutes: Math.round(s.activeSeconds / 60) })));
}

export interface PreviewOptions {
  date: string;
  /** 'rest' plans from now (today only); 'full' plans the whole day. */
  mode: 'full' | 'rest';
}

export async function previewDayPlan(ownerId: string, tz: string, dailyMinutes: number, opts: PreviewOptions) {
  const { preferences } = await getSettings(ownerId);
  const today = toLocalDate(new Date(), tz);
  const date = opts.date;
  const profile = preferences.growth ?? growthSchema.parse({});
  dailyMinutes = capacity(profile, date, dailyMinutes);
  const isToday = date === today;
  const now = isToday && opts.mode === 'rest' ? localMinute(new Date(), tz) : null;
  const dayStartAt = startOfLocalDay(date, tz);
  const { start: rangeStart, end: rangeEnd } = localRange(date, date, tz);
  const dbDate = toDbDate(date);
  const minuteOf = (d: Date) => Math.round((d.getTime() - dayStartAt.getTime()) / 60_000);

  const [energy, tasks, autoDone, interviews, examDay, behindDays, revisionsDue, playlist, dsaProblem] = await Promise.all([
    loadEnergy(ownerId, tz),
    prisma.task.findMany({
      where: {
        ownerId,
        autoPlanDate: null,
        status: { in: ['TODO', 'IN_PROGRESS', 'DONE'] },
        OR: [{ dueDate: { lte: dbDate } }, { plannedStart: { gte: rangeStart, lt: rangeEnd } }],
      },
      select: { id: true, title: true, status: true, priority: true, category: true, dueDate: true, plannedStart: true, estimatedMinutes: true, topicId: true },
    }),
    prisma.task.findMany({ where: { ownerId, autoPlanDate: dbDate, status: 'DONE' }, select: { autoKind: true, estimatedMinutes: true } }),
    prisma.interviewRound.findMany({
      where: { job: { ownerId, archivedAt: null }, outcome: 'PENDING', scheduledAt: { gte: rangeStart, lt: rangeEnd } },
      select: { name: true, scheduledAt: true, job: { select: { company: true } } },
    }),
    prisma.planDay.findFirst({ where: { roadmap: { ownerId, seedKey: EXAM_ROADMAP_KEY }, date: dbDate, status: 'PENDING' } }),
    prisma.planDay.findMany({
      where: { roadmap: { ownerId, seedKey: EXAM_ROADMAP_KEY }, date: { lt: dbDate }, status: 'PENDING' },
      orderBy: { dayNumber: 'asc' },
      take: 60,
      select: { dayNumber: true, title: true },
    }),
    prisma.revision.count({
      where: { ownerId, completedAt: null, dueDate: { lte: dbDate }, OR: [{ topic: { archivedAt: null } }, { dsaProblem: { archivedAt: null } }] },
    }),
    prisma.playlist.findFirst({
      where: { ownerId, archivedAt: null, videos: { some: { watched: false, removed: false } } },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, title: true, videos: { where: { watched: false, removed: false }, orderBy: { position: 'asc' }, take: 30, select: { title: true, durationSeconds: true } } },
    }),
    prisma.dsaProblem.findFirst({
      where: { ownerId, archivedAt: null, status: { in: ['NOT_STARTED', 'ATTEMPTED'] } },
      orderBy: [{ status: 'desc' }, { sheetOrder: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      select: { id: true, title: true, difficulty: true, topicId: true },
    }),
  ]);

  const doneByKind = new Map<string, number>();
  autoDone.forEach((t) => t.autoKind && doneByKind.set(t.autoKind, (doneByKind.get(t.autoKind) ?? 0) + (t.estimatedMinutes ?? 0)));
  const remaining = (key: string, minutes: number) => Math.max(0, minutes - (doneByKind.get(key) ?? 0));

  const items: PlanItem[] = [];
  const busy: (BusyBlock & { minutes: number; status?: string })[] = [];

  /* Fixed commitments: interviews and tasks you already time-blocked (future, or done). */
  for (const iv of interviews) {
    const s = minuteOf(iv.scheduledAt!);
    busy.push({ start: s, end: s + 60, minutes: 60, title: `🎤 ${iv.name} · ${iv.job.company}` });
  }
  for (const t of tasks) {
    const dueLocal = dateOnly(t.dueDate);
    const plannedToday = t.plannedStart && t.plannedStart >= rangeStart && t.plannedStart < rangeEnd;
    if (t.status === 'DONE') {
      if (plannedToday) {
        const s = minuteOf(t.plannedStart!);
        busy.push({ start: s, end: s + (t.estimatedMinutes ?? 30), minutes: t.estimatedMinutes ?? 30, title: t.title, taskId: t.id, status: 'DONE' });
      }
      continue;
    }
    const minutes = t.estimatedMinutes ?? 30;
    if (plannedToday && (now === null || minuteOf(t.plannedStart!) >= now)) {
      const s = minuteOf(t.plannedStart!);
      busy.push({ start: s, end: s + minutes, minutes, title: t.title, taskId: t.id, status: t.status });
      continue;
    }
    if (!plannedToday && dueLocal && dueLocal > date) continue;
    const overdue = dueLocal !== null && dueLocal < date;
    items.push({
      key: `task:${t.id}`,
      title: t.title,
      minutes,
      intensity: DEEP_CATEGORIES.has(t.category) ? 'deep' : 'light',
      priority: PRIORITY_SCORE[t.priority] + (overdue ? 5 : 0),
      kind: 'task',
      category: t.category,
      taskId: t.id,
      topicId: t.topicId,
      description: overdue ? `Overdue since ${dueLocal}` : null,
    });
  }

  /* CSPDCL exam plan for the day — built from the day's session breakdown (budget-aware, adaptive MCQs). */
  if (examDay && dailyMinutes > 0) {
    const examView = await examPlanView(ownerId, tz, dailyMinutes);
    const day = examView.days.find((d) => d.id === examDay.id);
    const SESSION: Record<string, { emoji: string; intensity: 'deep' | 'light'; priority: number; category: 'STUDY' | 'PRACTICE'; splittable?: boolean }> = {
      diagnostic: { emoji: '🧭', intensity: 'deep', priority: 97, category: 'PRACTICE', splittable: false },
      test: { emoji: '🧪', intensity: 'deep', priority: 96, category: 'PRACTICE', splittable: false },
      mock: { emoji: '🧪', intensity: 'deep', priority: 96, category: 'PRACTICE', splittable: false },
      concept: { emoji: '📘', intensity: 'deep', priority: 92, category: 'STUDY' },
      examples: { emoji: '✏️', intensity: 'deep', priority: 90, category: 'STUDY' },
      backlog: { emoji: '⏪', intensity: 'deep', priority: 88, category: 'STUDY' },
      mcq: { emoji: '📝', intensity: 'deep', priority: 86, category: 'PRACTICE' },
      analysis: { emoji: '🔍', intensity: 'light', priority: 84, category: 'PRACTICE' },
      revision: { emoji: '🔁', intensity: 'light', priority: 78, category: 'STUDY' },
      mistakes: { emoji: '🧾', intensity: 'light', priority: 64, category: 'PRACTICE' },
      general: { emoji: '🌐', intensity: 'light', priority: 62, category: 'STUDY' },
    };
    // Spaced revisions are planned separately below, so skip the breakdown's revision slot here.
    for (const [i, s] of (day?.breakdown.sessions ?? []).entries()) {
      if (s.kind === 'revision' && /^Spaced revision/.test(s.title)) continue;
      const cfg = SESSION[s.kind] ?? SESSION.revision;
      const key = `exam-${s.kind}:${s.topicId ?? i}`;
      const m = remaining(key, s.minutes);
      if (!m) continue;
      items.push({
        key,
        title: `${cfg.emoji} ${s.title}`,
        minutes: m,
        intensity: cfg.intensity,
        priority: cfg.priority,
        kind: 'exam',
        category: cfg.category,
        splittable: cfg.splittable,
        topicId: s.topicId ?? null,
        description: [`Day ${examDay.dayNumber}`, s.items?.slice(0, 6).join(', '), s.note].filter(Boolean).join(' · ').slice(0, 900),
      });
    }
  }
  if (behindDays[0]) {
    items.push({
      key: 'exam-behind',
      title: `⏪ ${behindDays.length > 1 ? 'Plan days missed' : `Day ${behindDays[0].dayNumber} missed`} — reschedule in Exam → 60-day plan`,
      minutes: 10,
      intensity: 'light',
      priority: 70,
      kind: 'exam',
      category: 'STUDY',
      description: 'Use “Reschedule missed days” to move the work into the next checkpoint (your history is kept).',
    });
  }

  /* Spaced-repetition reviews due. */
  if (revisionsDue) {
    items.push({ key: 'revisions', title: `🔁 Review ${revisionsDue} due topic${revisionsDue > 1 ? 's' : ''}`, minutes: Math.min(60, Math.max(15, revisionsDue * 8)), intensity: 'light', priority: 80, kind: 'revision', category: 'STUDY' });
  }

  /* Next videos of the playlist you are following. */
  if (playlist && preferences.playlistMinutesPerDay > 0) {
    let total = 0;
    const picked: string[] = [];
    for (const v of playlist.videos) {
      const len = Math.ceil((v.durationSeconds ?? 1200) / 60);
      if (picked.length && total + len > preferences.playlistMinutesPerDay) break;
      picked.push(v.title);
      total += len;
    }
    items.push({
      key: 'playlist',
      title: `▶ ${playlist.title.slice(0, 60)}: ${picked.length} video${picked.length > 1 ? 's' : ''}`,
      minutes: Math.max(10, total),
      intensity: 'light',
      priority: 55,
      kind: 'playlist',
      category: 'STUDY',
      description: picked.join(' · ').slice(0, 900),
    });
  }

  /* One DSA problem to keep the habit. */
  if (dsaProblem) {
    const key = `dsa:${dsaProblem.id}`;
    const m = remaining(key, dsaProblem.difficulty === 'HARD' ? 60 : 45);
    if (m) items.push({ key, title: `💻 DSA: ${dsaProblem.title}`, minutes: m, intensity: 'deep', priority: 50, kind: 'dsa', category: 'PRACTICE', topicId: dsaProblem.topicId });
  }

  /* 15 minutes of speaking practice, once you have started using the English section. */
  const [englishStarted, englishToday] = await Promise.all([
    prisma.englishQuestion.count({ where: { ownerId } }),
    prisma.speakingAttempt.count({ where: { ownerId, createdAt: { gte: rangeStart, lt: rangeEnd } } }),
  ]);
  if (englishStarted && !englishToday) {
    const m = remaining('english:speaking', 15);
    if (m) items.push({ key: 'english:speaking', title: '🗣 English: answer one interview question out loud', minutes: m, intensity: 'light', priority: 45, kind: 'english', category: 'PRACTICE', description: 'Open English → Practice. Record, read the tips, rate yourself.' });
  }

  const [practice, follow, ai] = await Promise.all([
    prisma.note.findMany({ where: {ownerId, archivedAt:null, tags:{has:'practice'}, category:'Growth lab'},
      select:{title:true,tags:true,createdAt:true}, orderBy:{createdAt:'desc'}, take:500 }),
    prisma.jobApplication.findFirst({where:{ownerId, archivedAt:null, status:{in:['APPLIED','SCREENING','INTERVIEW']},
      followUpDate:{lte:dbDate}}, orderBy:{followUpDate:'asc'}, select:{company:true,id:true}}),
    courseView(ownerId,tz),
  ]);
  const review = knowledge(practice.map(r => ({...r,createdAt:toLocalDate(r.createdAt,tz)})), date).find(r => r.ready);
  function suggest(kind:string, title:string, duration:number, priority:number, category:TaskCategory, key=kind) {
    const minutes = remaining(key,duration);
    if (minutes) items.push({key,kind,title:title.slice(0,200),minutes,priority,category,intensity:category==='CAREER'?'light':'deep'});
  }
  if (profile.check?.date === date && profile.check.outcome) suggest('outcome', profile.check.outcome,25,100,'STUDY');
  if (review) suggest('recall','Recall without notes · '+review.title,10,89,'PRACTICE');
  if(ai.installed && ['developer','deep'].includes(ai.meta.path) && ai.next && profile.mode!=='Exam' && profile.mode!=='Interview'){
    const key='ai:'+ai.next.id;
    const minutes=remaining(key,Math.min(45,ai.next.minutes??45));
    if(minutes)items.push({key,kind:'learn',title:('AI · '+ai.next.title).slice(0,200),topicId:ai.next.id,minutes,priority:87,intensity:'deep',category:'STUDY'});
  }
  if (profile.goal) suggest('learn','Practise · '+profile.goal,35,85,'STUDY');
  if (follow) suggest('follow','Follow up · '+follow.company,10,94,'CAREER','follow:'+follow.id);
  if (profile.mode === 'Interview') suggest('mock','Mock interview · '+(profile.role || 'technical round'),25,95,'PRACTICE');
  const fixedMinutes = busy.reduce((s, b) => s + b.minutes, 0);
  const autoDoneMinutes = [...doneByKind.values()].reduce((a,b) => a+b,0);
  const {planned, overflow: overBudget} = fitDay(items,profile.mode,dailyMinutes-fixedMinutes-autoDoneMinutes);
  const result = buildDayPlan(planned, busy, {
    dayStart: fromClock(preferences.dayStartTime),
    dayEnd: fromClock(preferences.dayEndTime),
    now,
    breakMinutes: preferences.planBreakMinutes,
    maxBlockMinutes: preferences.maxFocusBlockMinutes,
    energy: energy.curve,
  });

  const toIso = (m: number) => new Date(dayStartAt.getTime() + m * 60_000).toISOString();
  return {
    date,
    mode: now === null ? 'full' : 'rest',
    /** Instant of local midnight — the client converts dragged minutes back to times with it. */
    dayStartAt: dayStartAt.toISOString(),
    maxBlockMinutes: preferences.maxFocusBlockMinutes,
    window: { start: preferences.dayStartTime, end: preferences.dayEndTime, from: now },
    energy,
    blocks: result.blocks.map((b) => ({ ...b, startAt: toIso(b.start), endAt: toIso(b.end) })),
    fixed: busy.map((b) => ({ ...b, startAt: toIso(b.start), endAt: toIso(b.end) })).sort((a, b) => a.start - b.start),
    overflow: [...result.overflow, ...overBudget],
    freeMinutes: result.freeMinutes,
    plannedMinutes: result.plannedMinutes,
    totalCommitted: result.plannedMinutes + fixedMinutes + autoDoneMinutes,
    studyBudget: dailyMinutes,
  };
}

const PRIORITY_FROM_SCORE = (p: number): Priority => (p >= 90 ? 'URGENT' : p >= 80 ? 'HIGH' : p >= 55 ? 'MEDIUM' : 'LOW');

export interface ApplyBlock {
  key: string;
  title: string;
  startAt: string;
  minutes: number;
  kind: string;
  category: TaskCategory;
  priority: number;
  taskId?: string | null;
  topicId?: string | null;
  description?: string | null;
}

/** Replace not-yet-started generated blocks for the date with the new plan. Existing tasks are just re-timed. */
export async function applyDayPlan(ownerId: string, date: string, blocks: ApplyBlock[], totalCommitted: number) {
  const dbDate = toDbDate(date);
  return prisma.$transaction(async (tx) => {
    const removed = await tx.task.deleteMany({ where: { ownerId, autoPlanDate: dbDate, status: 'TODO' } });
    let created = 0;
    let moved = 0;
    for (const b of blocks) {
      if (b.taskId) {
        await tx.task.update({ where: { id: b.taskId, ownerId }, data: { plannedStart: new Date(b.startAt), dueDate: dbDate } });
        moved++;
      } else {
        await tx.task.create({
          data: {
            ownerId,
            title: b.title.slice(0, 300),
            description: b.description ?? null,
            category: b.category,
            priority: PRIORITY_FROM_SCORE(b.priority),
            dueDate: dbDate,
            plannedStart: new Date(b.startAt),
            estimatedMinutes: b.minutes,
            topicId: b.topicId ?? null,
            autoPlanDate: dbDate,
            autoKind: b.key,
            tags: ['auto-plan'],
          },
        });
        created++;
      }
    }
    const existing = await tx.dayPlan.findUnique({ where: { ownerId_date: { ownerId, date: dbDate } } });
    const data = { plannedMinutes: totalCommitted, blocks: blocks as unknown as Prisma.InputJsonValue };
    await tx.dayPlan.upsert({
      where: { ownerId_date: { ownerId, date: dbDate } },
      create: { ownerId, date: dbDate, ...data },
      update: { ...data, replans: { increment: existing ? 1 : 0 }, appliedAt: new Date() },
    });
    return { created, moved, replaced: removed.count };
  });
}
