import { useState } from 'react';
import { Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, IconButton, Menu, MenuItem, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AddRounded from '@mui/icons-material/AddRounded';
import LocalFireDepartmentRounded from '@mui/icons-material/LocalFireDepartmentRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import HotelRounded from '@mui/icons-material/HotelRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { addDays, eachDay, WEEKDAY_SHORT, weekdayOf } from '@levelup/shared';
import { useCreateHabitMutation, useDeleteHabitMutation, useHabitsQuery, useLogHabitMutation, useMeQuery, useUpdateHabitMutation } from '../api/endpoints';
import type { Habit } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, LoadingCards, PageHeader, QueryState, useConfirm, useToast } from '../components/ui';
import { fmtDate, todayIso } from '../lib/format';

const TEMPLATES = [
  { title: 'Gym workout', category: 'GYM', scheduledWeekdays: [1, 2, 3, 4, 5, 6], targetValue: 60, unit: 'min', color: '#F43F5E' },
  { title: 'Read 20 pages', category: 'READING', scheduledWeekdays: [0, 1, 2, 3, 4, 5, 6], targetValue: 20, unit: 'pages', color: '#F59E0B' },
  { title: 'Solve 2 DSA problems', category: 'CODING', scheduledWeekdays: [1, 2, 3, 4, 5, 6], targetValue: 2, unit: 'problems', color: '#14B8A6' },
  { title: 'Study 3 hours', category: 'LEARNING', scheduledWeekdays: [0, 1, 2, 3, 4, 5, 6], targetValue: 180, unit: 'min', color: '#6366F1' },
  { title: 'Meditate', category: 'MINDFULNESS', scheduledWeekdays: [0, 1, 2, 3, 4, 5, 6], targetValue: 10, unit: 'min', color: '#A855F7' },
  { title: 'Sleep by 11 pm', category: 'HEALTH', scheduledWeekdays: [0, 1, 2, 3, 4, 5, 6], targetValue: null, unit: null, color: '#38BDF8' },
];
const CYCLE: Record<string, 'DONE' | 'REST' | 'SKIPPED' | null> = { none: 'DONE', DONE: 'REST', REST: 'SKIPPED', SKIPPED: null };

function HabitDialog({ open, onClose, habit }: { open: boolean; onClose: () => void; habit: Habit | null }) {
  const [create] = useCreateHabitMutation();
  const [update] = useUpdateHabitMutation();
  const toast = useToast();
  const init = () => ({
    title: habit?.title ?? '',
    description: habit?.description ?? '',
    category: habit?.category ?? 'OTHER',
    scheduledWeekdays: habit?.scheduledWeekdays ?? [0, 1, 2, 3, 4, 5, 6],
    targetValue: habit?.targetValue ? String(habit.targetValue) : '',
    unit: habit?.unit ?? '',
    color: habit?.color ?? '#6366F1',
  });
  const [f, setF] = useState(init);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" slotProps={{ transition: { onEnter: () => setF(init()) } }}>
      <DialogTitle>{habit ? 'Edit habit' : 'New habit'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField autoFocus label="Habit" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField select label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
                {['GYM', 'READING', 'CODING', 'LEARNING', 'HEALTH', 'MINDFULNESS', 'OTHER'].map((c) => (
                  <MenuItem key={c} value={c}>
                    {c.toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField type="color" label="Colour" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} />
            </Grid>
            <Grid size={6}>
              <TextField type="number" label="Target (optional)" value={f.targetValue} onChange={(e) => setF({ ...f, targetValue: e.target.value })} />
            </Grid>
            <Grid size={6}>
              <TextField label="Unit" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="min, pages…" />
            </Grid>
          </Grid>
          <Box>
            <Typography variant="caption" color="text.secondary">
              Scheduled days (unscheduled days never break a streak)
            </Typography>
            <ToggleButtonGroup value={f.scheduledWeekdays} onChange={(_, v) => v.length && setF({ ...f, scheduledWeekdays: v })} size="small" sx={{ display: 'flex', flexWrap: 'wrap', mt: 0.5 }}>
              {WEEKDAY_SHORT.map((w, i) => (
                <ToggleButton key={w} value={i} sx={{ flex: 1 }}>
                  {w}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
          <TextField label="Why it matters (optional)" multiline minRows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!f.title.trim()}
          onClick={async () => {
            const body = { ...f, description: f.description || null, targetValue: f.targetValue ? Number(f.targetValue) : null, unit: f.unit || null };
            try {
              if (habit) await update({ id: habit.id, ...body }).unwrap();
              else await create(body).unwrap();
              toast(habit ? 'Habit updated' : 'Habit created');
              onClose();
            } catch (e) {
              toast(errorMessage(e), 'error');
            }
          }}
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function HabitCard({ h, today, days, onEdit }: { h: Habit; today: string; days: string[]; onEdit: () => void }) {
  const theme = useTheme();
  const [log] = useLogHabitMutation();
  const [update] = useUpdateHabitMutation();
  const [remove] = useDeleteHabitMutation();
  const confirm = useConfirm();
  const toast = useToast();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const color = h.color ?? theme.palette.primary.main;
  const logMap = new Map(h.logs.map((l) => [l.date, l.status]));
  const set = (date: string, status: 'DONE' | 'REST' | 'SKIPPED' | null) => log({ id: h.id, date, status }).unwrap().catch((e) => toast(errorMessage(e), 'error'));
  return (
    <Card sx={{ p: 2, borderLeft: 4, borderLeftColor: color, opacity: h.active ? 1 : 0.6 }}>
      <Stack direction="row" alignItems="flex-start" spacing={1}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }}>{h.title}</Typography>
          <Typography variant="caption" color="text.secondary">
            {h.category.toLowerCase()} · {h.scheduledWeekdays.length === 7 ? 'every day' : h.scheduledWeekdays.map((d) => WEEKDAY_SHORT[d]).join(', ')}
            {h.targetValue ? ` · ${h.targetValue} ${h.unit ?? ''}` : ''}
          </Typography>
        </Box>
        <Tooltip title="Current streak / best">
          <Chip icon={<LocalFireDepartmentRounded />} label={`${h.streak.current} · best ${h.streak.best}`} color={h.streak.current ? 'warning' : 'default'} size="small" />
        </Tooltip>
        <IconButton size="small" aria-label={`${h.title} options`} onClick={(e) => setMenu(e.currentTarget)}>
          <MoreVertRounded fontSize="small" />
        </IconButton>
        <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
          <MenuItem onClick={() => (setMenu(null), onEdit())}>Edit</MenuItem>
          <MenuItem onClick={() => (setMenu(null), void update({ id: h.id, active: !h.active }))}>{h.active ? 'Pause (archive)' : 'Resume'}</MenuItem>
          <MenuItem sx={{ color: 'error.main' }} onClick={async () => (setMenu(null), (await confirm({ title: `Delete "${h.title}"?`, description: 'All check-ins will be deleted.', danger: true, confirmLabel: 'Delete' })) && remove({ id: h.id }))}>
            Delete
          </MenuItem>
        </Menu>
      </Stack>
      <Stack direction="row" spacing={0.75} sx={{ mt: 1.5 }} justifyContent="space-between">
        {days.map((d) => {
          const st = logMap.get(d) ?? null;
          const scheduled = (h.scheduledWeekdays.length ? h.scheduledWeekdays : [0, 1, 2, 3, 4, 5, 6]).includes(weekdayOf(d));
          const future = d > today;
          return (
            <Tooltip key={d} title={`${fmtDate(d)} · ${st ? st.toLowerCase() : scheduled ? 'not logged' : 'not scheduled'} — click to cycle done → rest → skipped`}>
              <Box sx={{ textAlign: 'center', flex: 1 }}>
                <Typography variant="caption" color={d === today ? 'primary' : 'text.secondary'} sx={{ fontWeight: d === today ? 800 : 500 }}>
                  {WEEKDAY_SHORT[weekdayOf(d)][0]}
                </Typography>
                <IconButton
                  size="small"
                  disabled={future}
                  aria-label={`${h.title} on ${d}: ${st ?? 'none'}`}
                  onClick={() => set(d, CYCLE[st ?? 'none'])}
                  sx={{
                    display: 'flex',
                    mx: 'auto',
                    width: 34,
                    height: 34,
                    border: 1,
                    borderStyle: scheduled ? 'solid' : 'dashed',
                    borderColor: st === 'DONE' ? color : 'divider',
                    bgcolor: st === 'DONE' ? alpha(color, 0.85) : st === 'REST' ? alpha(theme.palette.info.main, 0.2) : 'transparent',
                    color: st === 'DONE' ? '#fff' : 'text.secondary',
                    '&:hover': { bgcolor: alpha(color, 0.3) },
                  }}
                >
                  {st === 'DONE' ? <CheckRounded fontSize="small" /> : st === 'REST' ? <HotelRounded sx={{ fontSize: 16 }} /> : st === 'SKIPPED' ? <CloseRounded sx={{ fontSize: 16 }} /> : null}
                </IconButton>
              </Box>
            </Tooltip>
          );
        })}
      </Stack>
      <Stack direction="row" justifyContent="space-between" sx={{ mt: 1.5 }}>
        <Typography variant="caption" color="text.secondary">
          30-day consistency: <strong>{h.consistency30.rate}%</strong> ({h.consistency30.done}/{h.consistency30.scheduled})
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {h.totalDone} total check-ins
        </Typography>
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(30, 1fr)', gap: '2px', mt: 1 }} aria-hidden>
        {eachDay(addDays(today, -29), today).map((d) => {
          const st = logMap.get(d);
          return <Box key={d} sx={{ height: 8, borderRadius: '2px', bgcolor: st === 'DONE' ? color : st === 'REST' ? alpha(theme.palette.info.main, 0.4) : 'action.hover' }} />;
        })}
      </Box>
    </Card>
  );
}

export default function HabitsPage() {
  const me = useMeQuery();
  const today = todayIso(me.data?.user.timezone);
  const [inactive, setInactive] = useState(false);
  const q = useHabitsQuery({ from: addDays(today, -30), to: today, includeInactive: inactive });
  const [create] = useCreateHabitMutation();
  const [dialog, setDialog] = useState<{ open: boolean; habit: Habit | null }>({ open: false, habit: null });
  const toast = useToast();
  const days = eachDay(addDays(today, -6), today);
  return (
    <Box>
      <PageHeader
        eyebrow="Consistency"
        title="Habits"
        subtitle="Custom schedules and rest days: unscheduled days and REST check-ins never break a streak. Tap a day to cycle done → rest → skipped."
        actions={
          <>
            <FormControlLabel control={<Switch size="small" checked={inactive} onChange={(e) => setInactive(e.target.checked)} />} label="Paused" />
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setDialog({ open: true, habit: null })}>
              New habit
            </Button>
          </>
        }
      />
      <QueryState
        q={q}
        loading={<LoadingCards count={3} height={170} />}
        empty={
          <Card sx={{ p: 3 }}>
            <EmptyState compact icon={<LocalFireDepartmentRounded />} title="Build your first habit" description="Start from a template or create your own." />
            <Stack direction="row" spacing={1} justifyContent="center" flexWrap="wrap" useFlexGap>
              {TEMPLATES.map((t) => (
                <Chip key={t.title} label={t.title} onClick={() => create(t).unwrap().then(() => toast(`Added "${t.title}"`))} icon={<AddRounded />} />
              ))}
            </Stack>
          </Card>
        }
      >
        {(list) => (
          <>
            <Grid container spacing={2}>
              {list.map((h) => (
                <Grid key={h.id} size={{ xs: 12, md: 6, xl: 4 }}>
                  <HabitCard h={h} today={today} days={days} onEdit={() => setDialog({ open: true, habit: h })} />
                </Grid>
              ))}
            </Grid>
            <Stack direction="row" spacing={1} sx={{ mt: 3 }} flexWrap="wrap" useFlexGap alignItems="center">
              <Typography variant="caption" color="text.secondary">
                Templates:
              </Typography>
              {TEMPLATES.filter((t) => !list.some((h) => h.title === t.title)).map((t) => (
                <Chip key={t.title} size="small" label={t.title} onClick={() => create(t).unwrap().then(() => toast(`Added "${t.title}"`))} icon={<AddRounded />} variant="outlined" />
              ))}
            </Stack>
          </>
        )}
      </QueryState>
      <HabitDialog open={dialog.open} habit={dialog.habit} onClose={() => setDialog({ open: false, habit: null })} />
    </Box>
  );
}
