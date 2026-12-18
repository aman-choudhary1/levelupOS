import { useMemo, type ReactNode } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Box, Button, Checkbox, Chip, Grid, IconButton, LinearProgress, List, ListItem, ListItemButton, ListItemIcon, ListItemText, Stack, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AddTaskRounded from '@mui/icons-material/AddTaskRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import QuizRounded from '@mui/icons-material/QuizRounded';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import TaskAltRounded from '@mui/icons-material/TaskAltRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import WorkHistoryRounded from '@mui/icons-material/WorkHistoryRounded';
import LocalFireDepartmentRounded from '@mui/icons-material/LocalFireDepartmentRounded';
import BoltRounded from '@mui/icons-material/BoltRounded';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import HotelRounded from '@mui/icons-material/HotelRounded';
import EmojiEventsRounded from '@mui/icons-material/EmojiEventsRounded';
import TuneRounded from '@mui/icons-material/TuneRounded';
import SmartDisplayRounded from '@mui/icons-material/SmartDisplayRounded';
import EventAvailableRounded from '@mui/icons-material/EventAvailableRounded';
import { useCompleteRevisionMutation, useDashboardQuery, useLogHabitMutation, useUpdateTaskMutation } from '../api/endpoints';
import type { Dashboard as DashboardData } from '../api/types';
import { EmptyState, ErrorState, FadeIn, LabeledProgress, LoadingCards, PriorityChip, SectionCard, StatCard, useToast } from '../components/ui';
import { Chart } from '../components/Chart';
import { Heatmap } from '../components/Heatmap';
import { fmtDate, fmtLongDay, greeting, minutesLabel, relativeDay } from '../lib/format';
import { openQuickAdd, useAppDispatch } from '../store';
import { JOB_STATUS_LABEL, ROADMAP_KIND_LABEL } from '@levelup/shared';
import { errorMessage } from '../api/base';

const ACTION_ICON: Record<string, ReactNode> = {
  focus: <PlayArrowRounded />,
  exam: <QuizRounded />,
  revision: <ReplayRounded />,
  task: <TaskAltRounded />,
  career: <WorkHistoryRounded />,
  habit: <LocalFireDepartmentRounded />,
  journal: <EmojiEventsRounded />,
  video: <SmartDisplayRounded />,
  plan: <EventAvailableRounded />,
};

function NextActions({ d }: { d: DashboardData }) {
  const theme = useTheme();
  const navigate = useNavigate();
  return (
    <SectionCard title="Your next best moves" subtitle="Ranked from your real plan, revisions, deadlines and targets">
      {d.nextActions.length === 0 ? (
        <EmptyState compact icon={<EmojiEventsRounded />} title="Everything on track" description="No overdue work, revisions or follow-ups. Add a task or start a focus session to keep momentum." />
      ) : (
        <List disablePadding>
          {d.nextActions.map((a, i) => (
            <ListItemButton key={a.id} onClick={() => navigate(a.href)} sx={{ mb: 0.75, border: 1, borderColor: i === 0 ? alpha(theme.palette.primary.main, 0.5) : 'divider', bgcolor: i === 0 ? alpha(theme.palette.primary.main, 0.08) : 'transparent' }}>
              <ListItemIcon sx={{ minWidth: 40, color: i === 0 ? 'primary.main' : 'text.secondary' }}>{ACTION_ICON[a.kind] ?? <BoltRounded />}</ListItemIcon>
              <ListItemText primary={a.title} secondary={a.detail} slotProps={{ primary: { fontWeight: 600 } }} />
              <ArrowForwardRounded fontSize="small" color="action" />
            </ListItemButton>
          ))}
        </List>
      )}
    </SectionCard>
  );
}

function Kpis({ d }: { d: DashboardData }) {
  const navigate = useNavigate();
  const k = d.kpis;
  const score = d.score?.score;
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)', xl: 'repeat(6, 1fr)' } }}>
      <StatCard label="Study today" value={minutesLabel(k.todayMinutes)} hint={`of ${minutesLabel(k.dailyMinutes)} target`} icon={<ScheduleRounded />} progress={k.dailyMinutes ? (k.todayMinutes / k.dailyMinutes) * 100 : 0} onClick={() => navigate('/focus')} />
      <StatCard label="Tasks today" value={`${k.tasksDone}/${k.tasksTotal}`} hint={k.overdueCount ? `${k.overdueCount} overdue` : 'none overdue'} icon={<TaskAltRounded />} color={k.overdueCount ? 'warning' : 'success'} progress={k.tasksTotal ? (k.tasksDone / k.tasksTotal) * 100 : 0} onClick={() => navigate('/planner')} />
      <StatCard label="Revisions due" value={k.dueRevisions} hint="spaced repetition" icon={<ReplayRounded />} color={k.dueRevisions ? 'warning' : 'success'} onClick={() => navigate('/revisions')} />
      <StatCard label="Follow-ups due" value={k.followUpsDue} hint="job applications" icon={<WorkHistoryRounded />} color={k.followUpsDue ? 'error' : 'success'} onClick={() => navigate('/jobs')} />
      <StatCard label="Study streak" value={`${k.studyStreak}d`} hint={`${minutesLabel(k.weekMinutes)} this week`} icon={<LocalFireDepartmentRounded />} color="warning" onClick={() => navigate('/analytics')} />
      <Tooltip
        title={
          d.score ? (
            <Box>
              {d.score.components.map((c) => (
                <div key={c.key}>
                  {c.key}: {c.included ? `${c.done}/${c.target} · weight ${c.effectiveWeight}%` : 'not planned (excluded)'}
                </div>
              ))}
            </Box>
          ) : (
            'Productivity score is hidden in Settings'
          )
        }
      >
        <Box>
          <StatCard label="Productivity" value={score === null || score === undefined ? '—' : score} hint={score === null || score === undefined ? 'nothing planned yet' : 'weighted, today'} icon={<BoltRounded />} color="info" progress={score ?? 0} onClick={() => navigate('/analytics')} />
        </Box>
      </Tooltip>
    </Box>
  );
}

function ExamCard({ d }: { d: DashboardData }) {
  const navigate = useNavigate();
  const e = d.exam;
  if (!e) return null;
  return (
    <SectionCard title="CSPDCL Programmer" subtitle="60-day plan · editable" action={<Button size="small" onClick={() => navigate('/exam')} endIcon={<ArrowForwardRounded />}>Open</Button>}>
      <Stack direction="row" spacing={3} sx={{ mb: 2 }}>
        <Box>
          <Typography sx={{ fontSize: 32, fontWeight: 800, lineHeight: 1 }}>{e.daysToExam ?? e.daysToPlanEnd ?? '—'}</Typography>
          <Typography variant="caption" color="text.secondary">
            {e.daysToExam !== null ? 'days to exam' : 'days left in plan'}
          </Typography>
        </Box>
        <Box>
          <Typography sx={{ fontSize: 32, fontWeight: 800, lineHeight: 1, color: e.behindBy ? 'warning.main' : 'success.main' }}>{e.behindBy}</Typography>
          <Typography variant="caption" color="text.secondary">
            plan days behind
          </Typography>
        </Box>
        {d.latestMock && (
          <Box>
            <Typography sx={{ fontSize: 32, fontWeight: 800, lineHeight: 1 }}>{d.latestMock.score}</Typography>
            <Typography variant="caption" color="text.secondary">
              last test /{d.latestMock.maxScore}
            </Typography>
          </Box>
        )}
      </Stack>
      {e.today ? (
        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
          <Typography variant="caption" color="primary" sx={{ fontWeight: 700 }}>
            TODAY · DAY {e.today.dayNumber} · {e.today.kind.toUpperCase()}
          </Typography>
          <Typography sx={{ fontWeight: 600 }}>{e.today.title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {e.today.practiceTarget} practice Qs · General: {e.today.generalFocus ?? '—'}
          </Typography>
          <Chip size="small" sx={{ mt: 1 }} color={e.today.status === 'DONE' ? 'success' : 'default'} label={e.today.status === 'DONE' ? 'Completed' : 'Pending'} />
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          No plan day scheduled today. {e.examDate ? '' : 'Set the exam date in Settings when it is announced.'}
        </Typography>
      )}
    </SectionCard>
  );
}

function Priorities({ d }: { d: DashboardData }) {
  const [update] = useUpdateTaskMutation();
  const dispatch = useAppDispatch();
  const toast = useToast();
  return (
    <SectionCard title="Today’s priorities" action={<Button size="small" startIcon={<AddTaskRounded />} onClick={() => dispatch(openQuickAdd('task'))}>Add</Button>}>
      {d.todayTasks.length === 0 ? (
        <EmptyState compact icon={<TaskAltRounded />} title="No tasks for today" description="Plan your top 3 priorities — press n anywhere." />
      ) : (
        <List dense disablePadding>
          {d.todayTasks.slice(0, 8).map((t) => (
            <ListItem key={t.id} disableGutters secondaryAction={<PriorityChip value={t.priority} />} sx={{ pr: 9 }}>
              <Checkbox
                edge="start"
                checked={t.status === 'DONE'}
                inputProps={{ 'aria-label': `Mark ${t.title} done` }}
                onChange={(e) =>
                  update({ id: t.id, status: e.target.checked ? 'DONE' : 'TODO' })
                    .unwrap()
                    .then(() => e.target.checked && toast('Nice — task complete'))
                    .catch((err) => toast(errorMessage(err), 'error'))
                }
              />
              <ListItemText
                primary={t.title}
                secondary={[t.topic?.title, t.project?.title, t.estimatedMinutes && minutesLabel(t.estimatedMinutes)].filter(Boolean).join(' · ') || undefined}
                slotProps={{ primary: { sx: { textDecoration: t.status === 'DONE' ? 'line-through' : 'none', opacity: t.status === 'DONE' ? 0.6 : 1 } } }}
              />
            </ListItem>
          ))}
        </List>
      )}
    </SectionCard>
  );
}

function Revisions({ d }: { d: DashboardData }) {
  const [complete] = useCompleteRevisionMutation();
  const toast = useToast();
  return (
    <SectionCard title="Due revisions" action={<Button size="small" component={RouterLink} to="/revisions">All</Button>}>
      {d.revisions.length === 0 ? (
        <EmptyState compact icon={<ReplayRounded />} title="Nothing due" description="Completing topics schedules reviews at 1, 3, 7, 15 and 30 days." />
      ) : (
        <List dense disablePadding>
          {d.revisions.slice(0, 6).map((r) => (
            <ListItem key={r.id} disableGutters>
              <ListItemText primary={r.topic?.title ?? r.dsaProblem?.title} secondary={r.topic ? r.topic.subject.roadmap.title : 'DSA problem'} />
              <Stack direction="row" spacing={0.5}>
                {(['AGAIN', 'GOOD', 'EASY'] as const).map((rating) => (
                  <Button key={rating} size="small" variant={rating === 'GOOD' ? 'contained' : 'outlined'} onClick={() => complete({ id: r.id, rating }).unwrap().then(() => toast(`Reviewed · ${rating.toLowerCase()}`))} sx={{ minWidth: 0, px: 1 }}>
                    {rating[0] + rating.slice(1).toLowerCase()}
                  </Button>
                ))}
              </Stack>
            </ListItem>
          ))}
        </List>
      )}
    </SectionCard>
  );
}

function Learning({ d }: { d: DashboardData }) {
  return (
    <SectionCard title="Learning progress" action={<Button size="small" component={RouterLink} to="/learn">Roadmaps</Button>}>
      {d.roadmaps.length === 0 ? (
        <EmptyState compact title="No roadmaps yet" description="Create your first roadmap or run the seed to import the provided ones." />
      ) : (
        <Stack spacing={2}>
          {d.roadmaps.map((r) => (
            <Box key={r.id} component={RouterLink} to={r.kind === 'EXAM' ? '/exam' : `/learn/${r.id}`} sx={{ color: 'inherit', textDecoration: 'none' }}>
              <LabeledProgress value={r.progress.percent} label={`${r.title}`} />
              <Typography variant="caption" color="text.secondary">
                {ROADMAP_KIND_LABEL[r.kind]} · {r.progress.completed}/{r.progress.total} topics
              </Typography>
            </Box>
          ))}
        </Stack>
      )}
    </SectionCard>
  );
}

function Weekly({ d }: { d: DashboardData }) {
  const theme = useTheme();
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => minutesLabel(v) },
      xAxis: { type: 'category', data: d.weekly.map((x) => fmtDate(x.date, true)) },
      yAxis: { type: 'value', axisLabel: { formatter: (v: number) => `${Math.round(v / 60)}h` } },
      series: [
        {
          type: 'bar',
          data: d.weekly.map((x) => x.minutes),
          barMaxWidth: 28,
          itemStyle: { borderRadius: [6, 6, 0, 0], color: theme.palette.primary.main },
          markLine: d.kpis.dailyMinutes ? { symbol: 'none', data: [{ yAxis: d.kpis.dailyMinutes, name: 'Target' }], lineStyle: { color: theme.palette.warning.main, type: 'dashed' }, label: { formatter: 'target' } } : undefined,
        },
      ],
    }),
    [d.weekly, d.kpis.dailyMinutes, theme],
  );
  const total = d.weekly.reduce((s, x) => s + x.minutes, 0);
  return (
    <SectionCard title="Last 7 days" subtitle={`${minutesLabel(total)} focused`}>
      <Chart option={option} height={220} summary={`Study minutes for the last 7 days: ${d.weekly.map((x) => `${x.date} ${x.minutes} minutes`).join(', ')}`} />
    </SectionCard>
  );
}

function Deadlines({ d }: { d: DashboardData }) {
  const navigate = useNavigate();
  return (
    <SectionCard title="Upcoming deadlines">
      {d.deadlines.length === 0 ? (
        <EmptyState compact title="Clear horizon" description="Tasks, goals, milestones, follow-ups and interviews with dates appear here." />
      ) : (
        <List dense disablePadding>
          {d.deadlines.map((x) => (
            <ListItemButton key={`${x.type}-${x.id}`} onClick={() => navigate(x.href)} sx={{ px: 1 }}>
              <ListItemText primary={x.title} secondary={x.type} />
              <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap', ml: 1 }}>
                {x.date ? (x.date.length > 10 ? new Date(x.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : relativeDay(x.date, d.today)) : ''}
              </Typography>
            </ListItemButton>
          ))}
        </List>
      )}
    </SectionCard>
  );
}

function Jobs({ d }: { d: DashboardData }) {
  const stages = ['SAVED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'REJECTED'];
  const max = Math.max(1, ...stages.map((s) => d.jobs[s] ?? 0));
  const total = Object.values(d.jobs).reduce((a, b) => a + b, 0);
  return (
    <SectionCard title="Job pipeline" action={<Button size="small" component={RouterLink} to="/jobs">Board</Button>}>
      {total === 0 ? (
        <EmptyState compact icon={<WorkHistoryRounded />} title="No applications tracked" description="Add roles you are interested in — LevelUp never applies on your behalf." />
      ) : (
        <Stack spacing={1}>
          {stages.map((s) => (
            <Stack key={s} direction="row" alignItems="center" spacing={1.5}>
              <Typography variant="body2" sx={{ width: 84 }}>
                {JOB_STATUS_LABEL[s]}
              </Typography>
              <LinearProgress variant="determinate" value={((d.jobs[s] ?? 0) / max) * 100} sx={{ flex: 1 }} color={s === 'OFFER' ? 'success' : s === 'REJECTED' ? 'error' : 'primary'} aria-label={`${JOB_STATUS_LABEL[s]} count`} />
              <Typography variant="body2" sx={{ width: 24, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                {d.jobs[s] ?? 0}
              </Typography>
            </Stack>
          ))}
        </Stack>
      )}
    </SectionCard>
  );
}

function Habits({ d }: { d: DashboardData }) {
  const [log] = useLogHabitMutation();
  const toast = useToast();
  return (
    <SectionCard title="Habits today" action={<Button size="small" component={RouterLink} to="/habits">All</Button>}>
      {d.habitsToday.length === 0 ? (
        <EmptyState compact icon={<LocalFireDepartmentRounded />} title="No habits scheduled today" description="Create gym, reading, coding or learning habits with your own weekly schedule." />
      ) : (
        <Stack spacing={1}>
          {d.habitsToday.map((h) => (
            <Stack key={h.id} direction="row" alignItems="center" justifyContent="space-between">
              <Typography sx={{ fontWeight: 600, textDecoration: h.status === 'DONE' ? 'line-through' : 'none', opacity: h.status ? 0.7 : 1 }}>{h.title}</Typography>
              <Stack direction="row" spacing={0.5}>
                <Tooltip title="Done">
                  <IconButton size="small" color={h.status === 'DONE' ? 'success' : 'default'} aria-label={`${h.title} done`} onClick={() => log({ id: h.id, date: d.today, status: h.status === 'DONE' ? null : 'DONE' }).unwrap().catch((e) => toast(errorMessage(e), 'error'))}>
                    <CheckRounded />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Rest day (keeps streak)">
                  <IconButton size="small" color={h.status === 'REST' ? 'info' : 'default'} aria-label={`${h.title} rest day`} onClick={() => log({ id: h.id, date: d.today, status: h.status === 'REST' ? null : 'REST' })}>
                    <HotelRounded fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            </Stack>
          ))}
        </Stack>
      )}
    </SectionCard>
  );
}

function Playlists({ d }: { d: DashboardData }) {
  const navigate = useNavigate();
  return (
    <SectionCard title="YouTube playlists" action={<Button size="small" component={RouterLink} to="/playlists">All</Button>}>
      {d.playlists.length === 0 ? (
        <EmptyState compact icon={<SmartDisplayRounded />} title="No playlists yet" description="Add the System Design / DSA / AI playlists you follow and track every video." action={<Button variant="outlined" onClick={() => navigate('/playlists')}>Add playlist</Button>} />
      ) : (
        <Stack spacing={1.75}>
          {d.playlists.map((p) => (
            <Box key={p.id} component={RouterLink} to={'/playlists/' + p.id} sx={{ color: 'inherit', textDecoration: 'none' }}>
              <LabeledProgress value={p.stats.percent} label={p.title} color={p.stats.percent >= 100 ? 'success' : 'primary'} />
              <Typography variant="caption" color="text.secondary" noWrap component="div">
                {p.stats.watched}/{p.stats.total} videos{p.stats.next ? ' · next: ' + p.stats.next.title : ' · completed'}
              </Typography>
            </Box>
          ))}
        </Stack>
      )}
    </SectionCard>
  );
}

function Level({ d }: { d: DashboardData }) {
  const theme = useTheme();
  return (
    <SectionCard title="Level" subtitle="XP is earned only from real activity">
      <Stack direction="row" alignItems="center" spacing={2}>
        <Box sx={{ width: 64, height: 64, borderRadius: 3, display: 'grid', placeItems: 'center', bgcolor: alpha(theme.palette.primary.main, 0.15), color: 'primary.main' }}>
          <Typography sx={{ fontSize: 28, fontWeight: 800 }}>{d.level.level}</Typography>
        </Box>
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontWeight: 700 }}>{d.level.xp.toLocaleString()} XP</Typography>
          <LinearProgress variant="determinate" value={d.level.progress} sx={{ my: 0.75 }} aria-label="Progress to next level" />
          <Typography variant="caption" color="text.secondary">
            {d.level.nextLevelXp - d.level.currentLevelXp} XP to level {d.level.level + 1}
          </Typography>
        </Box>
      </Stack>
    </SectionCard>
  );
}

export default function DashboardPage() {
  const q = useDashboardQuery(undefined, { pollingInterval: 5 * 60_000 });
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  if (q.isLoading) return <LoadingCards count={6} />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const show = (w: string) => d.widgets.includes(w);
  const widgets: Record<string, { node: ReactNode; md: number; lg: number }> = {
    nextActions: { node: <NextActions d={d} />, md: 12, lg: 6 },
    examCountdown: { node: <ExamCard d={d} />, md: 6, lg: 6 },
    priorities: { node: <Priorities d={d} />, md: 6, lg: 4 },
    revisions: { node: <Revisions d={d} />, md: 6, lg: 4 },
    learning: { node: <Learning d={d} />, md: 6, lg: 4 },
    weekly: { node: <Weekly d={d} />, md: 12, lg: 6 },
    deadlines: { node: <Deadlines d={d} />, md: 6, lg: 6 },
    heatmap: {
      node: (
        <SectionCard title="Activity heatmap" subtitle="Study minutes, last 12 months">
          <Heatmap days={d.heatmap} target={d.kpis.dailyMinutes || 60} />
        </SectionCard>
      ),
      md: 12,
      lg: 12,
    },
    jobs: { node: <Jobs d={d} />, md: 6, lg: 4 },
    habits: { node: <Habits d={d} />, md: 6, lg: 4 },
    playlists: { node: <Playlists d={d} />, md: 6, lg: 4 },
    level: { node: <Level d={d} />, md: 6, lg: 4 },
  };
  const order = d.widgets.filter((w) => w !== 'kpis' && widgets[w]);

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'flex-end' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="overline" color="primary">
            {fmtLongDay(d.today)}
          </Typography>
          <Typography variant="h1">
            {greeting()}, {d.name}.
          </Typography>
          <Typography color="text.secondary">Become better every day — here is what matters now.</Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button variant="contained" startIcon={<PlayArrowRounded />} onClick={() => navigate('/focus?start=1')}>
            Start focus
          </Button>
          <Button variant="outlined" startIcon={<AddTaskRounded />} onClick={() => dispatch(openQuickAdd('task'))}>
            Task
          </Button>
          <Button variant="outlined" startIcon={<ScheduleRounded />} onClick={() => dispatch(openQuickAdd('session'))}>
            Log time
          </Button>
          <Tooltip title="Customise widgets">
            <IconButton aria-label="Customise dashboard" onClick={() => navigate('/settings?tab=dashboard')}>
              <TuneRounded />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>
      {show('kpis') && (
        <FadeIn>
          <Box sx={{ mb: 2 }}>
            <Kpis d={d} />
          </Box>
        </FadeIn>
      )}
      <Grid container spacing={2}>
        {order.map((w, i) => (
          <Grid key={w} size={{ xs: 12, md: widgets[w].md, lg: widgets[w].lg }}>
            <FadeIn delay={Math.min(i, 8) * 0.03}>{widgets[w].node}</FadeIn>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}
