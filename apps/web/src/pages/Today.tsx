import { CheckIn } from '../components/CheckIn';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Card, Checkbox, Chip, Grid, IconButton, LinearProgress, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import EventAvailableRounded from '@mui/icons-material/EventAvailableRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import NightsStayRounded from '@mui/icons-material/NightsStayRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import CalendarMonthRounded from '@mui/icons-material/CalendarMonthRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import AutoAwesomeRounded from '@mui/icons-material/AutoAwesomeRounded';
import { addDays, fromClock, startOfLocalDay, toClock } from '@levelup/shared';
import ViewTimelineRounded from '@mui/icons-material/ViewTimelineRounded';
import ViewListRounded from '@mui/icons-material/ViewListRounded';
import { DayTimeline, TimelineTray, firstFreeSlot } from '../components/DayTimeline';
import {
  useActiveSessionQuery,
  useDayPlanStatusQuery,
  useDistractionsQuery,
  useEnergyQuery,
  useMeQuery,
  useSettingsQuery,
  useShutdownSummaryQuery,
  useStartSessionMutation,
  useTasksQuery,
  useUpdateTaskMutation,
} from '../api/endpoints';
import type { Task } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, LoadingList, PageHeader, SectionCard, StatCard, useToast } from '../components/ui';
import { EnergyChart, PlanDayDialog, ShutdownDialog, distractionLabel } from '../components/productivity';
import { TaskDialog } from '../components/TaskDialog';
import { fmtLongDay, greeting, minutesLabel, todayIso } from '../lib/format';

const KIND_CHIP: Record<string, string> = { revisions: 'Revision', playlist: 'Playlist', 'exam-study': 'Exam', 'exam-practice': 'Exam', 'exam-general': 'Exam', 'exam-mock': 'Mock', 'exam-catchup': 'Catch-up', english: 'English' };

/** Local minute-of-day for an ISO instant in the browser's zone (the app's zone in practice). */
const minuteOf = (iso: string, tz: string) => {
  const p = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).formatToParts(new Date(iso));
  return Number(p.find((x) => x.type === 'hour')?.value) * 60 + Number(p.find((x) => x.type === 'minute')?.value);
};

export default function TodayPage() {
  const theme = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const me = useMeQuery();
  const tz = me.data?.user.timezone ?? 'Asia/Kolkata';
  const today = todayIso(tz);
  const tomorrow = addDays(today, 1);
  const settings = useSettingsQuery();
  const tasksQ = useTasksQuery({ from: today, to: today, includeDone: true });
  const plan = useDayPlanStatusQuery(today);
  const summary = useShutdownSummaryQuery(today);
  const energy = useEnergyQuery();
  const distractions = useDistractionsQuery({ from: today, to: today });
  const active = useActiveSessionQuery();
  const [startSession] = useStartSessionMutation();
  const [updateTask] = useUpdateTaskMutation();
  const [planOpen, setPlanOpen] = useState<null | { date: string; mode: 'full' | 'rest'; title: string }>(null);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<'timeline' | 'list'>(() => (localStorage.getItem('lu.todayView') as 'timeline' | 'list') ?? 'timeline');
  useEffect(() => localStorage.setItem('lu.todayView', view), [view]);
  const [nowMin, setNowMin] = useState(() => minuteOf(new Date().toISOString(), tz));

  useEffect(() => {
    const t = setInterval(() => setNowMin(minuteOf(new Date().toISOString(), tz)), 30_000);
    return () => clearInterval(t);
  }, [tz]);

  // Deep links from the dashboard: /today?plan=1 and /today?shutdown=1
  useEffect(() => {
    if (params.get('plan') === '1') setPlanOpen({ date: today, mode: 'rest', title: plan.data ? 'Re-plan the rest of today' : 'Plan my day' });
    if (params.get('shutdown') === '1') setShutdownOpen(true);
    if (params.get('plan') || params.get('shutdown')) setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const tasks = useMemo(() => (tasksQ.data ?? []).filter((t) => t.status !== 'CANCELLED'), [tasksQ.data]);
  const scheduled = tasks
    .filter((t) => t.plannedStart)
    .map((t) => {
      const start = minuteOf(t.plannedStart!, tz);
      return { t, start, end: start + (t.estimatedMinutes ?? 30) };
    })
    .sort((a, b) => a.start - b.start);
  const unscheduled = tasks.filter((t) => !t.plannedStart);
  const unscheduledOpen = unscheduled.filter((t) => t.status !== 'DONE');
  const dayStartMin = fromClock(settings.data?.preferences.dayStartTime ?? '07:00');
  const dayEndMin = fromClock(settings.data?.preferences.dayEndTime ?? '22:30');
  const midnight = startOfLocalDay(today, tz).getTime();
  const reschedule = (id: string, start: number, minutes: number) =>
    updateTask({ id, plannedStart: new Date(midnight + start * 60_000).toISOString(), estimatedMinutes: minutes, dueDate: today })
      .unwrap()
      .then(() => toast(`Moved to ${toClock(start)}–${toClock(start + minutes)}`, 'success'))
      .catch((e) => toast(errorMessage(e), 'error'));
  const unschedule = (id: string) =>
    updateTask({ id, plannedStart: null })
      .unwrap()
      .catch((e) => toast(errorMessage(e), 'error'));
  const current = scheduled.find((s) => s.start <= nowMin && nowMin < s.end && s.t.status !== 'DONE');
  const next = scheduled.find((s) => s.start > nowMin && s.t.status !== 'DONE');
  const doneCount = tasks.filter((t) => t.status === 'DONE').length;
  const plannedMin = plan.data?.plannedMinutes ?? tasks.reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0);
  const focusMin = summary.data?.focusMinutes ?? 0;
  const prefs = settings.data?.preferences;
  const [sh, sm] = (prefs?.shutdownTime ?? '21:30').split(':').map(Number);
  const shutdownDue = nowMin >= sh * 60 + sm - 60 && !plan.data?.shutdownAt;

  const startFocus = async (t: Task, minutes: number) => {
    try {
      await startSession({ kind: 'FOCUS', taskId: t.id, topicId: t.topicId, label: t.title, category: t.category, plannedMinutes: Math.max(5, minutes) }).unwrap();
      navigate('/focus');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const toggle = (t: Task, done: boolean) =>
    updateTask({ id: t.id, status: done ? 'DONE' : 'TODO' })
      .unwrap()
      .then(() => done && toast('Block done ✔'))
      .catch((e) => toast(errorMessage(e), 'error'));

  const openPlan = (date: string) =>
    setPlanOpen(
      date === today
        ? { date, mode: 'rest', title: plan.data ? 'Re-plan the rest of today' : 'Plan my day' }
        : { date, mode: 'full', title: 'Plan tomorrow' },
    );

  return (
    <Box>
      <PageHeader
        eyebrow={fmtLongDay(today)}
        title={`${greeting()}, ${me.data?.user.name ?? ''}`}
        subtitle={plan.data ? `Day planned${plan.data.replans ? ` · re-planned ${plan.data.replans}×` : ''}${plan.data.shutdownAt ? ' · closed for the night' : ''}` : 'One click turns your exam plan, revisions, tasks and playlists into a time-blocked day.'}
        actions={
          <>
            <Button variant="contained" startIcon={plan.data ? <ReplayRounded /> : <AutoAwesomeRounded />} onClick={() => openPlan(today)}>
              {plan.data ? 'Re-plan rest of day' : 'Plan my day'}
            </Button>
            <Button variant="outlined" startIcon={<CalendarMonthRounded />} onClick={() => openPlan(tomorrow)}>
              Plan tomorrow
            </Button>
            <Button variant={shutdownDue ? 'contained' : 'outlined'} color={shutdownDue ? 'secondary' : 'inherit'} startIcon={<NightsStayRounded />} onClick={() => setShutdownOpen(true)}>
              Shut down
            </Button>
          </>
        }
      />

      {settings.data && <CheckIn settings={settings.data} today={today} key={today} preview={()=>setPlanOpen({date:today,mode:'rest',title:'Preview today'})}/>}
      {!current && !next && !active.data && unscheduledOpen.length > 0 && (() => {
        const task = unscheduledOpen[0]!;
        return <Card sx={{mb:2,p:2}}>
          <Typography variant="overline">Next up</Typography>
          <Typography variant="h5">{task.title}</Typography>
          <Button onClick={()=>void startFocus(task,task.estimatedMinutes ?? 25)}>Start focus</Button>
        </Card>;
      })()}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, mb: 2 }}>
        <StatCard label="Focused today" value={minutesLabel(focusMin)} hint={plannedMin ? `of ${minutesLabel(plannedMin)} planned` : 'nothing planned yet'} progress={plannedMin ? (focusMin / plannedMin) * 100 : undefined} />
        <StatCard label="Blocks done" value={`${doneCount}/${tasks.length}`} color="success" progress={tasks.length ? (doneCount / tasks.length) * 100 : undefined} />
        <StatCard label="Distractions" value={distractions.data?.total ?? 0} hint={distractions.data?.byKind[0] ? `mostly ${distractionLabel(distractions.data.byKind[0].kind)}` : 'log them from Focus'} color="warning" onClick={() => navigate('/time-audit')} />
        <StatCard label="Peak focus" value={energy.data ? energy.data.peakHours.map((h) => `${h}`).join(' · ') : '—'} hint={energy.data?.personalized ? 'your best hours' : 'default until 8 sessions'} color="info" />
      </Box>

      {shutdownDue && (
        <Alert severity="info" icon={<NightsStayRounded />} action={<Button color="inherit" onClick={() => setShutdownOpen(true)}>Start</Button>} sx={{ mb: 2 }}>
          Time to close the day — 2 minutes to review, move leftovers and set tomorrow’s top 3.
        </Alert>
      )}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 8 }}>
          {current ? (
            <Card sx={{ p: 2.5, mb: 2, border: 2, borderColor: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.06) }}>
              <Typography variant="overline" color="primary">
                Now · {toClock(current.start)}–{toClock(current.end)}
              </Typography>
              <Typography variant="h3" sx={{ mb: 1 }}>
                {current.t.title}
              </Typography>
              {current.t.description && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {current.t.description}
                </Typography>
              )}
              <LinearProgress variant="determinate" value={((nowMin - current.start) / (current.end - current.start)) * 100} sx={{ mb: 2 }} aria-label="Block time elapsed" />
              <Stack direction="row" spacing={1}>
                {active.data ? (
                  <Button variant="contained" onClick={() => navigate('/focus')}>
                    Open running timer
                  </Button>
                ) : (
                  <Button variant="contained" startIcon={<PlayArrowRounded />} onClick={() => void startFocus(current.t, current.end - nowMin)}>
                    Start focus ({minutesLabel(current.end - nowMin)})
                  </Button>
                )}
                {current.t.autoKind?.startsWith('ai:') && <Button onClick={()=>navigate('/ai-course?lesson='+current.t.topicId)}>Read lesson</Button>}
                <Button variant="outlined" color="success" onClick={() => void toggle(current.t, true)}>
                  Mark done
                </Button>
              </Stack>
            </Card>
          ) : next ? (
            <Alert severity="success" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => void startFocus(next.t, next.end - next.start)}>Start early</Button>}>
              Free until {toClock(next.start)} — next: <strong>{next.t.title}</strong>
            </Alert>
          ) : null}

          <SectionCard
            title="Today’s timeline"
            subtitle={view === 'timeline' ? 'Drag to move · drag the bottom edge to resize · click to edit' : undefined}
            action={
              <Stack direction="row" spacing={1} alignItems="center">
                <ToggleButtonGroup size="small" exclusive value={view} onChange={(_, v) => v && setView(v)} aria-label="Timeline view">
                  <ToggleButton value="timeline" aria-label="Timeline view">
                    <ViewTimelineRounded fontSize="small" />
                  </ToggleButton>
                  <ToggleButton value="list" aria-label="List view">
                    <ViewListRounded fontSize="small" />
                  </ToggleButton>
                </ToggleButtonGroup>
                <Button size="small" startIcon={<AddRounded />} onClick={() => setCreating(true)}>
                  Add
                </Button>
              </Stack>
            }
          >
            {tasksQ.isLoading ? (
              <LoadingList rows={6} />
            ) : tasks.length === 0 ? (
              <EmptyState
                icon={<EventAvailableRounded />}
                title="Nothing planned yet"
                description="Let the planner build your day from your exam plan, due revisions, tasks and playlists — deep work goes into your best focus hours."
                action={<Button variant="contained" startIcon={<AutoAwesomeRounded />} onClick={() => openPlan(today)}>Plan my day</Button>}
              />
            ) : view === 'timeline' ? (
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: unscheduledOpen.length ? 8 : 12 }}>
                  <DayTimeline
                    blocks={scheduled.map(({ t, start }) => ({
                      id: t.id,
                      title: t.title,
                      start,
                      minutes: t.estimatedMinutes ?? 30,
                      tone: t.status === 'DONE' ? 'done' : t.category === 'STUDY' || t.category === 'PRACTICE' || t.category === 'PROJECT' ? 'deep' : 'light',
                      locked: t.status === 'DONE',
                      badge: t.autoKind ? KIND_CHIP[t.autoKind] ?? (t.autoKind.startsWith('dsa') ? 'DSA' : 'Auto') : null,
                    }))}
                    dayStart={dayStartMin}
                    dayEnd={dayEndMin}
                    nowMinute={nowMin}
                    energy={energy.data?.curve}
                    peakHours={energy.data?.peakHours}
                    onChange={(id, start, minutes) => void reschedule(id, start, minutes)}
                    onRemove={(id) => void unschedule(id)}
                    onDropTray={(id, start) => {
                      const t = tasks.find((x) => x.id === id);
                      if (t) void reschedule(id, start, t.estimatedMinutes ?? 30);
                    }}
                    onOpen={(id) => setEditing(tasks.find((x) => x.id === id) ?? null)}
                  />
                </Grid>
                {unscheduledOpen.length > 0 && (
                  <Grid size={{ xs: 12, md: 4 }}>
                    <TimelineTray
                      title="Not time-blocked"
                      items={unscheduledOpen.map((t) => ({ id: t.id, title: t.title, minutes: t.estimatedMinutes ?? 30, tone: t.category === 'STUDY' || t.category === 'PRACTICE' ? 'deep' : 'light' }))}
                      onPlace={(id) => {
                        const t = tasks.find((x) => x.id === id)!;
                        const m = t.estimatedMinutes ?? 30;
                        const from = Math.max(dayStartMin, nowMin);
                        const slot = firstFreeSlot(scheduled.filter((s) => s.t.status !== 'DONE').map((s) => ({ start: s.start, minutes: s.end - s.start })), m, from, dayEndMin, 5);
                        if (slot === null) toast('No free slot left today — drag it onto the timeline', 'warning');
                        else void reschedule(id, slot, m);
                      }}
                    />
                  </Grid>
                )}
              </Grid>
            ) : (
              <Stack spacing={1}>
                {scheduled.map(({ t, start, end }) => {
                  const isNow = current?.t.id === t.id;
                  const past = end <= nowMin && t.status !== 'DONE';
                  return (
                    <Box
                      key={t.id}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        p: 1,
                        borderRadius: 2,
                        border: 1,
                        borderColor: isNow ? 'primary.main' : 'divider',
                        opacity: t.status === 'DONE' ? 0.55 : 1,
                        bgcolor: past ? alpha(theme.palette.warning.main, 0.06) : 'transparent',
                      }}
                    >
                      <Checkbox size="small" checked={t.status === 'DONE'} onChange={(e) => void toggle(t, e.target.checked)} inputProps={{ 'aria-label': `Done: ${t.title}` }} />
                      <Typography variant="body2" sx={{ width: 92, flexShrink: 0, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                        {toClock(start)}–{toClock(Math.min(end, 1439))}
                      </Typography>
                      <Box sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setEditing(t)}>
                        <Typography variant="body2" sx={{ fontWeight: 600, textDecoration: t.status === 'DONE' ? 'line-through' : 'none' }} noWrap title={t.title}>
                          {t.title}
                        </Typography>
                        {past && (
                          <Typography variant="caption" color="warning.main">
                            missed — re-plan to fit it in later
                          </Typography>
                        )}
                      </Box>
                      {t.autoKind && <Chip size="small" variant="outlined" label={KIND_CHIP[t.autoKind] ?? (t.autoKind.startsWith('dsa') ? 'DSA' : 'Auto')} sx={{ display: { xs: 'none', sm: 'flex' } }} />}
                      {t.status !== 'DONE' && !active.data && (
                        <Tooltip title="Start focus on this">
                          <IconButton size="small" color="primary" aria-label={`Start focus: ${t.title}`} onClick={() => void startFocus(t, end - start)}>
                            <PlayArrowRounded />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  );
                })}
                {unscheduled.length > 0 && (
                  <>
                    <Typography variant="overline" color="text.secondary" sx={{ pt: 1 }}>
                      Not time-blocked
                    </Typography>
                    {unscheduled.map((t) => (
                      <Box key={t.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, opacity: t.status === 'DONE' ? 0.55 : 1 }}>
                        <Checkbox size="small" checked={t.status === 'DONE'} onChange={(e) => void toggle(t, e.target.checked)} inputProps={{ 'aria-label': `Done: ${t.title}` }} />
                        <Typography variant="body2" sx={{ flex: 1, cursor: 'pointer', textDecoration: t.status === 'DONE' ? 'line-through' : 'none' }} onClick={() => setEditing(t)}>
                          {t.title}
                        </Typography>
                      </Box>
                    ))}
                  </>
                )}
                {scheduled.some((s) => s.end <= nowMin && s.t.status !== 'DONE') && (
                  <Button size="small" startIcon={<ReplayRounded />} sx={{ alignSelf: 'flex-start' }} onClick={() => openPlan(today)}>
                    Re-plan rest of day
                  </Button>
                )}
              </Stack>
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <Stack spacing={2}>
            <SectionCard title="Your focus hours">{energy.data ? <EnergyChart energy={energy.data} /> : <LoadingList rows={2} />}</SectionCard>
            <SectionCard title="Today so far">
              {summary.data ? (
                <Stack spacing={0.75}>
                  <Typography variant="body2">✅ {summary.data.done.length} tasks finished</Typography>
                  <Typography variant="body2">🔁 {summary.data.counts.revisionsDone} revisions · 📘 {summary.data.counts.topicsCompleted} topics</Typography>
                  <Typography variant="body2">▶️ {summary.data.counts.videosWatched} videos · 💻 {summary.data.counts.problemsSolved} DSA solved</Typography>
                  <Typography variant="body2">📝 {summary.data.counts.questionsAnswered} MCQs answered</Typography>
                  {summary.data.distractions.length > 0 && (
                    <Typography variant="body2" color="text.secondary">
                      Distractions: {summary.data.distractions.map((x) => `${distractionLabel(x.kind)} ×${x.count}`).join(' · ')}
                    </Typography>
                  )}
                  <Button size="small" sx={{ alignSelf: 'flex-start', mt: 1 }} onClick={() => navigate('/time-audit')}>
                    Open time audit
                  </Button>
                </Stack>
              ) : (
                <LoadingList rows={3} />
              )}
            </SectionCard>
          </Stack>
        </Grid>
      </Grid>

      {planOpen && <PlanDayDialog open date={planOpen.date} mode={planOpen.mode} title={planOpen.title} onClose={() => setPlanOpen(null)} />}
      <ShutdownDialog open={shutdownOpen} date={today} onClose={() => setShutdownOpen(false)} onPlanTomorrow={() => openPlan(tomorrow)} />
      <TaskDialog open={Boolean(editing)} task={editing} onClose={() => setEditing(null)} />
      <TaskDialog open={creating} defaults={{ dueDate: today }} onClose={() => setCreating(false)} />
    </Box>
  );
}
