import { Router } from 'express';
import { addDays, dateOnly, diffDays, startOfWeek, toDbDate, weekdayOf } from '@levelup/shared';
import { prisma } from '../db.js';
import { ok } from '../lib/http.js';
import { ownerId, tz } from '../middleware.js';
import { getSettings, today } from '../services/common.js';
import { roadmapsWithProgress } from '../services/learning.js';
import { scoreSeries, studyMinutesByDay, studyStreak, xpSummary } from '../services/metrics.js';
import { EXAM_ROADMAP_KEY } from '../services/exam.js';
import { materializeRecurring } from './planner.js';
import { playlistStats } from './playlists.js';

const ACTIVE_JOB = ['SAVED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'] as const;

interface NextAction {
  id: string;
  kind: string;
  title: string;
  detail: string;
  href: string;
  priority: number;
}

export function dashboardRoutes() {
  const r = Router();

  r.get('/dashboard', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const t = today(zone);
    const dbToday = toDbDate(t);
    await materializeRecurring(owner, t, addDays(t, 7), zone);
    const { preferences } = await getSettings(owner);
    const dailyMinutes = req.auth!.dailyMinutes;

    const [
      minutes365,
      todayTasks,
      overdueCount,
      dueRevisions,
      followUps,
      interviews,
      roadmaps,
      upcomingTasks,
      goals,
      milestones,
      habits,
      jobCounts,
      examRoadmap,
      score,
      xp,
      activeSession,
      latestMock,
      dayPlan,
    ] = await Promise.all([
      studyMinutesByDay(owner, addDays(t, -364), t, zone),
      prisma.task.findMany({
        where: { ownerId: owner, dueDate: dbToday, status: { not: 'CANCELLED' } },
        orderBy: [{ status: 'asc' }, { priority: 'desc' }, { plannedStart: { sort: 'asc', nulls: 'last' } }],
        include: { topic: { select: { id: true, title: true } }, project: { select: { id: true, title: true } } },
      }),
      prisma.task.count({ where: { ownerId: owner, dueDate: { lt: dbToday }, status: { in: ['TODO', 'IN_PROGRESS'] } } }),
      prisma.revision.findMany({
        where: { ownerId: owner, completedAt: null, dueDate: { lte: dbToday }, OR: [{ topic: { archivedAt: null } }, { dsaProblem: { archivedAt: null } }] },
        orderBy: { dueDate: 'asc' },
        take: 50,
        include: {
          topic: { select: { id: true, title: true, subject: { select: { title: true, roadmap: { select: { id: true, title: true } } } } } },
          dsaProblem: { select: { id: true, title: true } },
        },
      }),
      prisma.jobApplication.findMany({
        where: { ownerId: owner, archivedAt: null, status: { in: [...ACTIVE_JOB] }, followUpDate: { lte: toDbDate(addDays(t, 7)) } },
        orderBy: { followUpDate: 'asc' },
        select: { id: true, company: true, role: true, followUpDate: true, status: true },
      }),
      prisma.interviewRound.findMany({
        where: { job: { ownerId: owner, archivedAt: null }, outcome: 'PENDING', scheduledAt: { gte: new Date(Date.now() - 3600_000), lte: new Date(Date.now() + 14 * 86_400_000) } },
        orderBy: { scheduledAt: 'asc' },
        include: { job: { select: { id: true, company: true, role: true } } },
      }),
      roadmapsWithProgress(owner),
      prisma.task.findMany({
        where: { ownerId: owner, dueDate: { gt: dbToday, lte: toDbDate(addDays(t, 7)) }, status: { in: ['TODO', 'IN_PROGRESS'] } },
        orderBy: { dueDate: 'asc' },
        take: 15,
        select: { id: true, title: true, dueDate: true, priority: true },
      }),
      prisma.goal.findMany({
        where: { ownerId: owner, status: 'ACTIVE', targetDate: { lte: toDbDate(addDays(t, 30)) } },
        orderBy: { targetDate: 'asc' },
        select: { id: true, title: true, targetDate: true },
      }),
      prisma.milestone.findMany({
        where: { project: { ownerId: owner, status: { in: ['ACTIVE', 'IDEA', 'PAUSED'] } }, status: 'OPEN', dueDate: { lte: toDbDate(addDays(t, 14)) } },
        orderBy: { dueDate: 'asc' },
        select: { id: true, title: true, dueDate: true, project: { select: { id: true, title: true } } },
      }),
      prisma.habit.findMany({
        where: { ownerId: owner, active: true },
        orderBy: { order: 'asc' },
        include: { logs: { where: { date: dbToday } } },
      }),
      prisma.jobApplication.groupBy({ by: ['status'], where: { ownerId: owner, archivedAt: null }, _count: { _all: true } }),
      prisma.roadmap.findFirst({
        where: { ownerId: owner, seedKey: EXAM_ROADMAP_KEY },
        select: {
          id: true,
          title: true,
          targetDate: true,
          planDays: { where: { date: { lte: dbToday } }, select: { id: true, date: true, status: true, title: true, dayNumber: true, practiceTarget: true, generalFocus: true, kind: true }, orderBy: { dayNumber: 'asc' } },
        },
      }),
      scoreSeries(owner, t, t, zone, dailyMinutes),
      xpSummary(owner),
      prisma.studySession.findFirst({ where: { ownerId: owner, status: { in: ['ACTIVE', 'PAUSED'] } }, select: { id: true, status: true, label: true } }),
      prisma.testAttempt.findFirst({ where: { ownerId: owner, status: 'SUBMITTED' }, orderBy: { submittedAt: 'desc' }, select: { id: true, scoreQuarters: true, maxScore: true, submittedAt: true, test: { select: { title: true, type: true } } } }),
      prisma.dayPlan.findUnique({ where: { ownerId_date: { ownerId: owner, date: dbToday } }, select: { id: true, shutdownAt: true } }),
    ]);

    const playlistRows = await prisma.playlist.findMany({
      where: { ownerId: owner, archivedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 6,
      select: { id: true, title: true, thumbnailUrl: true, channelTitle: true, videos: { select: { id: true, videoId: true, title: true, position: true, watched: true, removed: true, durationSeconds: true } } },
    });
    const playlists = playlistRows.map(({ videos, ...p }) => ({ ...p, stats: playlistStats(videos) }));
    const days = minutes365.days;
    const todayMinutes = days[days.length - 1]?.minutes ?? 0;
    const weekStart = startOfWeek(t);
    const week = days.filter((d) => d.date >= weekStart);
    const last7 = days.slice(-7);
    const last30 = days.slice(-30);
    const examToday = examRoadmap?.planDays.find((d) => dateOnly(d.date) === t) ?? null;
    const examBehind = examRoadmap?.planDays.filter((d) => d.status === 'PENDING' && dateOnly(d.date)! < t).length ?? 0;
    const wd = weekdayOf(t);
    const habitsToday = habits
      .filter((h) => (h.scheduledWeekdays.length ? h.scheduledWeekdays : [0, 1, 2, 3, 4, 5, 6]).includes(wd))
      .map((h) => ({ id: h.id, title: h.title, category: h.category, color: h.color, status: h.logs[0]?.status ?? null }));
    const followUpsDue = followUps.filter((f) => dateOnly(f.followUpDate)! <= t);

    /* ── rule-based "next best actions" (no AI, derived from real data) ── */
    const actions: NextAction[] = [];
    if (activeSession) actions.push({ id: 'session', kind: 'focus', title: 'Finish your running focus session', detail: activeSession.label ?? 'Session in progress', href: '/focus', priority: 100 });
    if (examToday && examToday.status === 'PENDING')
      actions.push({ id: 'exam-day', kind: 'exam', title: `Exam plan · Day ${examToday.dayNumber}: ${examToday.title}`, detail: `${examToday.practiceTarget} practice questions · general: ${examToday.generalFocus ?? '—'}`, href: '/exam?tab=plan', priority: 90 });
    if (dueRevisions.length) actions.push({ id: 'revisions', kind: 'revision', title: `Review ${dueRevisions.length} due topic${dueRevisions.length > 1 ? 's' : ''}`, detail: 'Spaced repetition keeps what you learned', href: '/revisions', priority: 85 });
    const urgent = todayTasks.filter((x) => x.status !== 'DONE' && (x.priority === 'URGENT' || x.priority === 'HIGH'));
    if (urgent.length) actions.push({ id: 'urgent', kind: 'task', title: urgent[0].title, detail: `${urgent.length} high-priority task${urgent.length > 1 ? 's' : ''} today`, href: '/planner', priority: 80 });
    if (followUpsDue.length) actions.push({ id: 'followups', kind: 'career', title: `Follow up with ${followUpsDue[0].company}`, detail: `${followUpsDue.length} follow-up${followUpsDue.length > 1 ? 's' : ''} due`, href: `/jobs?open=${followUpsDue[0].id}`, priority: 75 });
    if (overdueCount) actions.push({ id: 'overdue', kind: 'task', title: `Reschedule ${overdueCount} overdue task${overdueCount > 1 ? 's' : ''}`, detail: 'Clear the backlog or move it to today', href: '/planner?view=overdue', priority: 70 });
    if (todayMinutes < dailyMinutes && dailyMinutes > 0)
      actions.push({ id: 'study', kind: 'focus', title: `Study ${dailyMinutes - todayMinutes} more minutes today`, detail: `${todayMinutes}/${dailyMinutes} min logged`, href: '/focus', priority: 60 });
    const continuing = playlists.find((p) => p.stats.next && p.stats.watched > 0) ?? playlists.find((p) => p.stats.next);
    if (continuing?.stats.next)
      actions.push({
        id: 'playlist',
        kind: 'video',
        title: `Continue ${continuing.title}`,
        detail: `Next: ${continuing.stats.next.title} · ${continuing.stats.watched}/${continuing.stats.total} watched`,
        href: `/playlists/${continuing.id}`,
        priority: 55,
      });
    const pendingHabits = habitsToday.filter((h) => !h.status);
    if (pendingHabits.length) actions.push({ id: 'habits', kind: 'habit', title: `Check in ${pendingHabits.length} habit${pendingHabits.length > 1 ? 's' : ''}`, detail: pendingHabits.slice(0, 3).map((h) => h.title).join(', '), href: '/habits', priority: 50 });
    const localHour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(new Date()));
    const localMin = localHour * 60;
    const [sh, sm] = preferences.shutdownTime.split(':').map(Number);
    if (!dayPlan && localHour < 17)
      actions.push({ id: 'plan', kind: 'plan', title: 'Plan your day', detail: 'One click: time-blocks from your exam plan, revisions, tasks and playlists', href: '/today?plan=1', priority: 95 });
    if (!dayPlan?.shutdownAt && localMin >= sh * 60 + sm - 60)
      actions.push({ id: 'shutdown', kind: 'journal', title: 'Shut down your day', detail: '2 minutes: review, move leftovers, pick tomorrow’s top 3', href: '/today?shutdown=1', priority: 92 });

    const deadlines = [
      ...upcomingTasks.map((x) => ({ type: 'task', id: x.id, title: x.title, date: dateOnly(x.dueDate), href: '/planner' })),
      ...goals.map((g) => ({ type: 'goal', id: g.id, title: g.title, date: dateOnly(g.targetDate), href: '/goals' })),
      ...milestones.map((m) => ({ type: 'milestone', id: m.id, title: `${m.project.title}: ${m.title}`, date: dateOnly(m.dueDate), href: `/projects/${m.project.id}` })),
      ...followUps.filter((f) => dateOnly(f.followUpDate)! > t).map((f) => ({ type: 'follow-up', id: f.id, title: `Follow up · ${f.company}`, date: dateOnly(f.followUpDate), href: `/jobs?open=${f.id}` })),
      ...interviews.map((i) => ({ type: 'interview', id: i.id, title: `${i.name} · ${i.job.company}`, date: i.scheduledAt?.toISOString() ?? null, href: `/jobs?open=${i.job.id}` })),
      ...(preferences.examDate ? [{ type: 'exam', id: 'exam', title: 'CSPDCL Programmer exam', date: preferences.examDate, href: '/exam' }] : []),
    ].sort((a, b) => String(a.date).localeCompare(String(b.date)));

    ok(res, {
      today: t,
      name: req.auth!.name,
      timezone: zone,
      kpis: {
        todayMinutes,
        dailyMinutes,
        weekMinutes: week.reduce((s, d) => s + d.minutes, 0),
        weeklyHoursTarget: preferences.weeklyStudyHoursTarget,
        tasksDone: todayTasks.filter((x) => x.status === 'DONE').length,
        tasksTotal: todayTasks.length,
        overdueCount,
        dueRevisions: dueRevisions.length,
        followUpsDue: followUpsDue.length,
        studyStreak: studyStreak(days, t),
      },
      score: preferences.showProductivityScore ? score[0] : null,
      level: { level: xp.level, xp: xp.xp, progress: xp.progress, currentLevelXp: xp.currentLevelXp, nextLevelXp: xp.nextLevelXp },
      nextActions: actions.sort((a, b) => b.priority - a.priority).slice(0, 6),
      todayTasks,
      revisions: dueRevisions.slice(0, 10),
      roadmaps: roadmaps.map((rm) => ({ id: rm.id, title: rm.title, kind: rm.kind, progress: rm.progress, color: rm.color })),
      weekly: last7,
      last30,
      heatmap: days,
      deadlines: deadlines.slice(0, 12),
      habitsToday,
      jobs: Object.fromEntries(jobCounts.map((j) => [j.status, j._count._all])),
      exam: examRoadmap
        ? {
            roadmapId: examRoadmap.id,
            today: examToday ? { ...examToday, date: dateOnly(examToday.date) } : null,
            behindBy: examBehind,
            examDate: preferences.examDate,
            daysToExam: preferences.examDate ? diffDays(t, preferences.examDate) : null,
            planEnd: dateOnly(examRoadmap.targetDate),
            daysToPlanEnd: examRoadmap.targetDate ? diffDays(t, dateOnly(examRoadmap.targetDate)!) : null,
          }
        : null,
      latestMock: latestMock ? { ...latestMock, score: (latestMock.scoreQuarters ?? 0) / 4 } : null,
      playlists: playlists.slice(0, 4),
      widgets: preferences.dashboardWidgets,
    });
  });

  /** In-app reminders computed on request from real records (respects notification preferences). */
  r.get('/notifications', async (req, res) => {
    const owner = ownerId(req);
    const zone = tz(req);
    const t = today(zone);
    const dbToday = toDbDate(t);
    const { preferences } = await getSettings(owner);
    const [revisions, overdue, dueToday, followUps, interviews, offers] = await Promise.all([
      preferences.notifyRevisions ? prisma.revision.count({ where: { ownerId: owner, completedAt: null, dueDate: { lte: dbToday } } }) : 0,
      preferences.notifyTasks ? prisma.task.count({ where: { ownerId: owner, dueDate: { lt: dbToday }, status: { in: ['TODO', 'IN_PROGRESS'] } } }) : 0,
      preferences.notifyTasks ? prisma.task.count({ where: { ownerId: owner, dueDate: dbToday, status: { in: ['TODO', 'IN_PROGRESS'] } } }) : 0,
      preferences.notifyFollowUps
        ? prisma.jobApplication.findMany({ where: { ownerId: owner, archivedAt: null, status: { in: [...ACTIVE_JOB] }, followUpDate: { lte: dbToday } }, select: { id: true, company: true } })
        : [],
      preferences.notifyFollowUps
        ? prisma.interviewRound.findMany({
            where: { job: { ownerId: owner, archivedAt: null }, outcome: 'PENDING', scheduledAt: { gte: new Date(), lte: new Date(Date.now() + 36 * 3600_000) } },
            select: { id: true, name: true, scheduledAt: true, job: { select: { id: true, company: true } } },
          })
        : [],
      preferences.notifyFollowUps
        ? prisma.jobApplication.findMany({ where: { ownerId: owner, archivedAt: null, status: 'OFFER', offerDeadline: { lte: toDbDate(addDays(t, 3)) } }, select: { id: true, company: true, offerDeadline: true } })
        : [],
    ]);
    const items = [
      ...(revisions ? [{ id: `rev-${t}`, severity: 'info', title: `${revisions} revision${revisions > 1 ? 's' : ''} due`, href: '/revisions' }] : []),
      ...(overdue ? [{ id: `overdue-${t}`, severity: 'warning', title: `${overdue} overdue task${overdue > 1 ? 's' : ''}`, href: '/planner?view=overdue' }] : []),
      ...(dueToday ? [{ id: `today-${t}`, severity: 'info', title: `${dueToday} task${dueToday > 1 ? 's' : ''} due today`, href: '/planner' }] : []),
      ...followUps.map((f) => ({ id: `fu-${f.id}-${t}`, severity: 'warning', title: `Follow up with ${f.company}`, href: `/jobs?open=${f.id}` })),
      ...interviews.map((i) => ({ id: `iv-${i.id}`, severity: 'error', title: `${i.name} with ${i.job.company} at ${i.scheduledAt?.toISOString()}`, href: `/jobs?open=${i.job.id}`, at: i.scheduledAt })),
      ...offers.map((o) => ({ id: `offer-${o.id}`, severity: 'error', title: `Offer decision due for ${o.company} (${dateOnly(o.offerDeadline)})`, href: `/jobs?open=${o.id}` })),
    ];
    ok(res, items);
  });

  r.get('/level', async (req, res) => ok(res, await xpSummary(ownerId(req))));

  return r;
}
