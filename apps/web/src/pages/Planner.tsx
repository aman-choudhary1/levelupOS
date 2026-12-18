import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import TodayRounded from '@mui/icons-material/TodayRounded';
import RepeatRounded from '@mui/icons-material/RepeatRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import EventRepeatRounded from '@mui/icons-material/EventRepeatRounded';
import InboxRounded from '@mui/icons-material/InboxRounded';
import { addDays, eachDay, endOfMonth, startOfMonth, startOfWeek, WEEKDAY_SHORT, weekdayOf } from '@levelup/shared';
import {
  useCreateRecurringMutation,
  useDeleteRecurringMutation,
  useMeQuery,
  useOverdueTasksQuery,
  useRecurringQuery,
  useRescheduleOverdueMutation,
  useTasksQuery,
  useUpdateRecurringMutation,
  useUpdateTaskMutation,
} from '../api/endpoints';
import type { Recurring, Task } from '../api/types';
import { EmptyState, LoadingList, PageHeader, PriorityChip, QueryState, SectionCard, useConfirm, useToast } from '../components/ui';
import { TaskDialog, type TaskDefaults } from '../components/TaskDialog';
import { fmtDate, fmtLongDay, minutesLabel, todayIso } from '../lib/format';
import { errorMessage } from '../api/base';

const PRIORITY_RANK: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const sortTasks = (a: Task, b: Task) =>
  (a.status === 'DONE' ? 1 : 0) - (b.status === 'DONE' ? 1 : 0) || (a.plannedStart ?? '9').localeCompare(b.plannedStart ?? '9') || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];

function TaskRow({ t, onOpen, compact }: { t: Task; onOpen: (t: Task) => void; compact?: boolean }) {
  const [update] = useUpdateTaskMutation();
  const toast = useToast();
  const done = t.status === 'DONE';
  return (
    <ListItem disableGutters disablePadding secondaryAction={!compact && <PriorityChip value={t.priority} />} sx={{ pr: compact ? 0 : 9 }}>
      <Checkbox
        size="small"
        checked={done}
        inputProps={{ 'aria-label': `Complete ${t.title}` }}
        onChange={(e) => update({ id: t.id, status: e.target.checked ? 'DONE' : 'TODO' }).unwrap().catch((err) => toast(errorMessage(err), 'error'))}
      />
      <ListItemButton onClick={() => onOpen(t)} sx={{ py: 0.5, px: 1 }}>
        <ListItemText
          primary={
            <Stack direction="row" spacing={0.75} alignItems="center">
              {t.recurringTemplateId && <RepeatRounded sx={{ fontSize: 14, color: 'text.secondary' }} />}
              <span style={{ textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.6 : 1 }}>{t.title}</span>
            </Stack>
          }
          secondary={
            compact
              ? undefined
              : [t.plannedStart && new Date(t.plannedStart).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }), t.estimatedMinutes && minutesLabel(t.estimatedMinutes), t.category.toLowerCase(), t.topic?.title, t.project?.title, t.job?.company]
                  .filter(Boolean)
                  .join(' · ')
          }
          slotProps={{ primary: { variant: compact ? 'body2' : 'body1', component: 'div' } }}
        />
      </ListItemButton>
    </ListItem>
  );
}

/** Day timeline for time blocking: tasks with a start time are placed on the hour grid. */
function DayView({ date, tasks, onOpen, onCreate, dailyMinutes }: { date: string; tasks: Task[]; onOpen: (t: Task) => void; onCreate: (d: TaskDefaults) => void; dailyMinutes: number }) {
  const theme = useTheme();
  const blocked = tasks.filter((t) => t.plannedStart && t.status !== 'CANCELLED');
  const unblocked = tasks.filter((t) => !t.plannedStart && t.status !== 'CANCELLED').sort(sortTasks);
  const hours = Array.from({ length: 18 }, (_, i) => i + 6); // 06:00–23:00
  const est = tasks.filter((t) => t.status !== 'CANCELLED').reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0);
  const studyEst = tasks.filter((t) => t.status !== 'CANCELLED' && (t.category === 'STUDY' || t.category === 'PRACTICE')).reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0);
  const HOUR = 56;
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 5 }}>
        <SectionCard title="Tasks" subtitle={`${tasks.filter((t) => t.status === 'DONE').length}/${tasks.filter((t) => t.status !== 'CANCELLED').length} done · ${minutesLabel(est)} estimated`} action={<Button size="small" startIcon={<AddRounded />} onClick={() => onCreate({ dueDate: date })}>Add</Button>}>
          {est > 10 * 60 && <Alert severity="warning" sx={{ mb: 1 }}>{minutesLabel(est)} planned — more than 10 hours. Consider moving something.</Alert>}
          {dailyMinutes > 0 && studyEst > dailyMinutes && <Alert severity="info" sx={{ mb: 1 }}>Study/practice estimates ({minutesLabel(studyEst)}) exceed your daily study budget ({minutesLabel(dailyMinutes)}).</Alert>}
          {unblocked.length === 0 && blocked.length === 0 ? (
            <EmptyState compact title="Nothing planned" description="Add tasks, or click an hour on the timeline to block time." />
          ) : (
            <List dense disablePadding>
              {[...unblocked, ...blocked.sort(sortTasks)].map((t) => (
                <TaskRow key={t.id} t={t} onOpen={onOpen} />
              ))}
            </List>
          )}
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 7 }}>
        <SectionCard title="Time blocks" subtitle="Click an hour to block time">
          <Box sx={{ position: 'relative', height: hours.length * HOUR, overflowY: 'auto' }}>
            {hours.map((h, i) => (
              <Box
                key={h}
                role="button"
                tabIndex={0}
                aria-label={`Block time at ${h}:00`}
                onClick={() => {
                  const d = new Date(`${date}T${String(h).padStart(2, '0')}:00:00`);
                  onCreate({ dueDate: date, plannedStart: d.toISOString() });
                }}
                onKeyDown={(e) => e.key === 'Enter' && onCreate({ dueDate: date, plannedStart: new Date(`${date}T${String(h).padStart(2, '0')}:00:00`).toISOString() })}
                sx={{ position: 'absolute', top: i * HOUR, left: 0, right: 0, height: HOUR, borderTop: 1, borderColor: 'divider', cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}
              >
                <Typography variant="caption" color="text.secondary" sx={{ pl: 0.5 }}>
                  {String(h).padStart(2, '0')}:00
                </Typography>
              </Box>
            ))}
            {blocked.map((t) => {
              const d = new Date(t.plannedStart!);
              const top = (d.getHours() - 6 + d.getMinutes() / 60) * HOUR;
              const height = Math.max(28, ((t.estimatedMinutes ?? 30) / 60) * HOUR - 4);
              if (top < 0) return null;
              return (
                <Box
                  key={t.id}
                  onClick={() => onOpen(t)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onOpen(t)}
                  sx={{
                    position: 'absolute',
                    top: top + 2,
                    left: 56,
                    right: 8,
                    height,
                    borderRadius: 2,
                    px: 1.25,
                    py: 0.5,
                    overflow: 'hidden',
                    cursor: 'pointer',
                    bgcolor: alpha(t.status === 'DONE' ? theme.palette.success.main : theme.palette.primary.main, 0.18),
                    borderLeft: 3,
                    borderColor: t.status === 'DONE' ? 'success.main' : 'primary.main',
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                    {t.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })} · {minutesLabel(t.estimatedMinutes ?? 30)}
                  </Typography>
                </Box>
              );
            })}
          </Box>
        </SectionCard>
      </Grid>
    </Grid>
  );
}

function WeekView({ start, tasks, today, onOpen, onCreate }: { start: string; tasks: Task[]; today: string; onOpen: (t: Task) => void; onCreate: (d: TaskDefaults) => void }) {
  const days = eachDay(start, addDays(start, 6));
  return (
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)', xl: 'repeat(7, 1fr)' } }}>
      {days.map((d) => {
        const list = tasks.filter((t) => t.dueDate === d && t.status !== 'CANCELLED').sort(sortTasks);
        const est = list.reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0);
        return (
          <Paper key={d} sx={{ p: 1.25, minHeight: 180, borderColor: d === today ? 'primary.main' : undefined }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
              <Box>
                <Typography variant="caption" color={d === today ? 'primary' : 'text.secondary'} sx={{ fontWeight: 700 }}>
                  {WEEKDAY_SHORT[weekdayOf(d)].toUpperCase()}
                </Typography>
                <Typography sx={{ fontWeight: 700 }}>{fmtDate(d, true)}</Typography>
              </Box>
              <IconButton size="small" aria-label={`Add task on ${d}`} onClick={() => onCreate({ dueDate: d })}>
                <AddRounded fontSize="small" />
              </IconButton>
            </Stack>
            {est > 0 && (
              <Typography variant="caption" color={est > 600 ? 'warning.main' : 'text.secondary'}>
                {minutesLabel(est)} planned
              </Typography>
            )}
            <List dense disablePadding>
              {list.map((t) => (
                <TaskRow key={t.id} t={t} onOpen={onOpen} compact />
              ))}
            </List>
          </Paper>
        );
      })}
    </Box>
  );
}

function MonthView({ month, tasks, today, onPick }: { month: string; tasks: Task[]; today: string; onPick: (d: string) => void }) {
  const theme = useTheme();
  const first = startOfMonth(month);
  const gridStart = startOfWeek(first);
  const days = eachDay(gridStart, addDays(gridStart, 41));
  return (
    <Paper sx={{ p: 1 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5 }}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
          <Typography key={w} variant="caption" color="text.secondary" sx={{ textAlign: 'center', fontWeight: 700, py: 0.5 }}>
            {w}
          </Typography>
        ))}
        {days.map((d) => {
          const list = tasks.filter((t) => t.dueDate === d && t.status !== 'CANCELLED');
          const inMonth = d.slice(0, 7) === month.slice(0, 7);
          return (
            <Box
              key={d}
              role="button"
              tabIndex={0}
              aria-label={`${fmtDate(d)}: ${list.length} tasks`}
              onClick={() => onPick(d)}
              onKeyDown={(e) => e.key === 'Enter' && onPick(d)}
              sx={{
                minHeight: { xs: 56, md: 96 },
                p: 0.75,
                borderRadius: 1.5,
                cursor: 'pointer',
                opacity: inMonth ? 1 : 0.4,
                border: 1,
                borderColor: d === today ? 'primary.main' : 'divider',
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                {Number(d.slice(8))}
              </Typography>
              <Stack spacing={0.25} sx={{ display: { xs: 'none', md: 'flex' } }}>
                {list.slice(0, 3).map((t) => (
                  <Typography key={t.id} variant="caption" noWrap sx={{ px: 0.5, borderRadius: 0.75, bgcolor: alpha(t.status === 'DONE' ? theme.palette.success.main : theme.palette.primary.main, 0.16), textDecoration: t.status === 'DONE' ? 'line-through' : 'none' }}>
                    {t.title}
                  </Typography>
                ))}
                {list.length > 3 && (
                  <Typography variant="caption" color="text.secondary">
                    +{list.length - 3} more
                  </Typography>
                )}
              </Stack>
              {list.length > 0 && <Box sx={{ display: { xs: 'block', md: 'none' }, width: 6, height: 6, borderRadius: '50%', bgcolor: 'primary.main', mt: 0.5 }} />}
            </Box>
          );
        })}
      </Box>
    </Paper>
  );
}

function InboxView({ onOpen }: { onOpen: (t: Task) => void }) {
  const overdue = useOverdueTasksQuery();
  const inbox = useTasksQuery({ inbox: true, includeDone: false });
  const [reschedule, r] = useRescheduleOverdueMutation();
  const toast = useToast();
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard
          title="Overdue"
          action={
            (overdue.data?.length ?? 0) > 0 && (
              <Button size="small" startIcon={<TodayRounded />} disabled={r.isLoading} onClick={() => reschedule({}).unwrap().then((x) => toast(`Moved ${x.moved} tasks to today`))}>
                Move all to today
              </Button>
            )
          }
        >
          <QueryState q={overdue} empty={<EmptyState compact title="No overdue tasks" description="You are on top of things." />}>
            {(list) => (
              <List dense disablePadding>
                {list.map((t) => (
                  <Box key={t.id}>
                    <TaskRow t={t} onOpen={onOpen} />
                    <Typography variant="caption" color="error" sx={{ pl: 6 }}>
                      due {fmtDate(t.dueDate)}
                    </Typography>
                  </Box>
                ))}
              </List>
            )}
          </QueryState>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Inbox" subtitle="Captured tasks without a date or project">
          <QueryState q={inbox} empty={<EmptyState compact icon={<InboxRounded />} title="Inbox zero" description="Capture ideas fast with n — schedule them later." />}>
            {(list) => (
              <List dense disablePadding>
                {list.map((t) => (
                  <TaskRow key={t.id} t={t} onOpen={onOpen} />
                ))}
              </List>
            )}
          </QueryState>
        </SectionCard>
      </Grid>
    </Grid>
  );
}

const RULE_LABEL = (r: Recurring['rule']) =>
  r.type === 'DAILY'
    ? 'Every day'
    : r.type === 'WEEKDAYS'
      ? 'Weekdays'
      : r.type === 'WEEKLY'
        ? `Weekly on ${(r.weekdays ?? []).map((w) => WEEKDAY_SHORT[w]).join(', ')}`
        : r.type === 'MONTHLY'
          ? `Monthly on day ${r.dayOfMonth}`
          : `Every ${r.everyDays} days`;

function RecurringView() {
  const q = useRecurringQuery();
  const [create, c] = useCreateRecurringMutation();
  const [update] = useUpdateRecurringMutation();
  const [remove] = useDeleteRecurringMutation();
  const confirm = useConfirm();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', type: 'DAILY', weekdays: [1, 3, 5] as number[], dayOfMonth: 1, everyDays: 2, plannedTime: '', estimatedMinutes: '', category: 'STUDY', priority: 'MEDIUM', startDate: todayIso(), endDate: '' });
  const rule =
    f.type === 'WEEKLY' ? { type: 'WEEKLY', weekdays: f.weekdays } : f.type === 'MONTHLY' ? { type: 'MONTHLY', dayOfMonth: Number(f.dayOfMonth) } : f.type === 'INTERVAL' ? { type: 'INTERVAL', everyDays: Number(f.everyDays) } : { type: f.type };
  const submit = async () => {
    try {
      await create({
        title: f.title,
        rule,
        startDate: f.startDate,
        endDate: f.endDate || null,
        plannedTime: f.plannedTime || null,
        estimatedMinutes: f.estimatedMinutes ? Number(f.estimatedMinutes) : null,
        category: f.category,
        priority: f.priority,
      }).unwrap();
      toast('Recurring task created');
      setOpen(false);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  return (
    <SectionCard title="Recurring templates" subtitle="Occurrences are generated once per date — never duplicated" action={<Button size="small" startIcon={<AddRounded />} onClick={() => setOpen(true)}>New</Button>}>
      <QueryState q={q} empty={<EmptyState compact icon={<EventRepeatRounded />} title="No recurring tasks" description="E.g. daily revision, weekly mock test, monthly portfolio review." />}>
        {(list) => (
          <List disablePadding>
            {list.map((t) => (
              <ListItem
                key={t.id}
                divider
                secondaryAction={
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Switch checked={t.active} onChange={(e) => update({ id: t.id, active: e.target.checked })} inputProps={{ 'aria-label': `${t.title} active` }} />
                    <IconButton
                      aria-label={`Delete ${t.title}`}
                      onClick={async () => (await confirm({ title: 'Delete recurring task?', description: 'Future unstarted occurrences are removed; completed ones stay in history.', danger: true, confirmLabel: 'Delete' })) && remove({ id: t.id })}
                    >
                      <DeleteOutlineRounded />
                    </IconButton>
                  </Stack>
                }
              >
                <ListItemText primary={t.title} secondary={`${RULE_LABEL(t.rule)}${t.plannedTime ? ` at ${t.plannedTime}` : ''} · from ${fmtDate(t.startDate)}${t.endDate ? ` to ${fmtDate(t.endDate)}` : ''}`} />
              </ListItem>
            ))}
          </List>
        )}
      </QueryState>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>New recurring task</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField autoFocus label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            <TextField select label="Repeats" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <MenuItem value="DAILY">Every day</MenuItem>
              <MenuItem value="WEEKDAYS">Weekdays (Mon–Fri)</MenuItem>
              <MenuItem value="WEEKLY">Specific weekdays</MenuItem>
              <MenuItem value="MONTHLY">Monthly</MenuItem>
              <MenuItem value="INTERVAL">Every N days</MenuItem>
            </TextField>
            {f.type === 'WEEKLY' && (
              <ToggleButtonGroup value={f.weekdays} onChange={(_, v) => v.length && setF({ ...f, weekdays: v })} size="small" aria-label="Weekdays">
                {WEEKDAY_SHORT.map((w, i) => (
                  <ToggleButton key={w} value={i}>
                    {w}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            )}
            {f.type === 'MONTHLY' && <TextField type="number" label="Day of month" value={f.dayOfMonth} onChange={(e) => setF({ ...f, dayOfMonth: Number(e.target.value) })} slotProps={{ htmlInput: { min: 1, max: 31 } }} />}
            {f.type === 'INTERVAL' && <TextField type="number" label="Every N days" value={f.everyDays} onChange={(e) => setF({ ...f, everyDays: Number(e.target.value) })} slotProps={{ htmlInput: { min: 1, max: 365 } }} />}
            <Grid container spacing={2}>
              <Grid size={6}>
                <TextField type="time" label="Time (optional)" value={f.plannedTime} onChange={(e) => setF({ ...f, plannedTime: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              </Grid>
              <Grid size={6}>
                <TextField type="number" label="Estimate (min)" value={f.estimatedMinutes} onChange={(e) => setF({ ...f, estimatedMinutes: e.target.value })} />
              </Grid>
              <Grid size={6}>
                <TextField type="date" label="Starts" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              </Grid>
              <Grid size={6}>
                <TextField type="date" label="Ends (optional)" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              </Grid>
              <Grid size={6}>
                <TextField select label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
                  {['STUDY', 'PRACTICE', 'CAREER', 'PROJECT', 'PERSONAL', 'HEALTH'].map((x) => (
                    <MenuItem key={x} value={x}>
                      {x.toLowerCase()}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={6}>
                <TextField select label="Priority" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
                  {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((x) => (
                    <MenuItem key={x} value={x}>
                      {x.toLowerCase()}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={!f.title.trim() || c.isLoading} onClick={() => void submit()}>
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </SectionCard>
  );
}

export default function PlannerPage() {
  const me = useMeQuery();
  const tz = me.data?.user.timezone ?? 'Asia/Kolkata';
  const today = todayIso(tz);
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? 'day';
  const [cursor, setCursor] = useState(today);
  const [editing, setEditing] = useState<Task | null>(null);
  const [creating, setCreating] = useState<TaskDefaults | null>(null);
  const [showDone, setShowDone] = useState(true);

  const range = useMemo(() => {
    if (view === 'week') return { from: startOfWeek(cursor), to: addDays(startOfWeek(cursor), 6) };
    if (view === 'month') {
      const gs = startOfWeek(startOfMonth(cursor));
      return { from: gs, to: addDays(gs, 41) };
    }
    return { from: cursor, to: cursor };
  }, [view, cursor]);
  const tasksQ = useTasksQuery({ from: range.from, to: range.to, includeDone: showDone }, { skip: view === 'overdue' || view === 'recurring' });
  const step = (n: number) => setCursor((c) => (view === 'month' ? startOfMonth(addDays(n > 0 ? endOfMonth(c) : startOfMonth(c), n)) : addDays(c, view === 'week' ? 7 * n : n)));
  const title = view === 'day' ? fmtLongDay(cursor) : view === 'week' ? `${fmtDate(range.from, true)} – ${fmtDate(range.to)}` : new Date(`${cursor}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <Box>
      <PageHeader
        eyebrow="Plan"
        title="Planner"
        subtitle="Daily, weekly and monthly planning with time blocking, recurring tasks and an overdue inbox."
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setCreating({ dueDate: view === 'day' ? cursor : today })}>
            New task
          </Button>
        }
      />
      <Tabs value={view} onChange={(_, v) => setParams({ view: v })} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
        <Tab value="day" label="Day" />
        <Tab value="week" label="Week" />
        <Tab value="month" label="Month" />
        <Tab value="overdue" label="Inbox & overdue" />
        <Tab value="recurring" label="Recurring" />
      </Tabs>
      {['day', 'week', 'month'].includes(view) && (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
          <IconButton aria-label="Previous" onClick={() => step(-1)}>
            <ChevronLeftRounded />
          </IconButton>
          <IconButton aria-label="Next" onClick={() => step(1)}>
            <ChevronRightRounded />
          </IconButton>
          <Button size="small" variant="outlined" onClick={() => setCursor(today)}>
            Today
          </Button>
          <Typography variant="h3" sx={{ ml: 1 }}>
            {title}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <FormControlLabel control={<Switch size="small" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />} label="Show completed" />
        </Stack>
      )}
      {view === 'overdue' ? (
        <InboxView onOpen={setEditing} />
      ) : view === 'recurring' ? (
        <RecurringView />
      ) : tasksQ.isLoading ? (
        <LoadingList rows={6} />
      ) : tasksQ.isError ? (
        <Alert severity="error">{errorMessage(tasksQ.error)}</Alert>
      ) : view === 'day' ? (
        <DayView date={cursor} tasks={tasksQ.data ?? []} onOpen={setEditing} onCreate={setCreating} dailyMinutes={me.data?.user.dailyMinutes ?? 0} />
      ) : view === 'week' ? (
        <WeekView start={range.from} tasks={tasksQ.data ?? []} today={today} onOpen={setEditing} onCreate={setCreating} />
      ) : (
        <MonthView
          month={cursor}
          tasks={tasksQ.data ?? []}
          today={today}
          onPick={(d) => {
            setCursor(d);
            setParams({ view: 'day' });
          }}
        />
      )}
      <TaskDialog open={Boolean(editing)} task={editing} onClose={() => setEditing(null)} />
      <TaskDialog open={Boolean(creating)} defaults={creating ?? undefined} onClose={() => setCreating(null)} />
    </Box>
  );
}
