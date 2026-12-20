import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  Rating,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import UndoRounded from '@mui/icons-material/UndoRounded';
import RestartAltRounded from '@mui/icons-material/RestartAltRounded';
import { fromClock, toClock } from '@levelup/shared';
import { DayTimeline, TimelineTray, findConflicts, firstFreeSlot, type TimelineBlock } from './DayTimeline';
import { useApplyDayPlanMutation, usePreviewDayPlanMutation, useShutdownMutation, useShutdownSummaryQuery } from '../api/endpoints';
import type { DayPlanPreview, EnergyProfile } from '../api/types';
import { errorMessage } from '../api/base';
import { Chart } from './Chart';
import { ErrorState, useToast } from './ui';
import { fmtLongDay, minutesLabel } from '../lib/format';

export const DISTRACTIONS: { kind: string; label: string; emoji: string }[] = [
  { kind: 'PHONE', label: 'Phone', emoji: '📱' },
  { kind: 'SOCIAL', label: 'Social media', emoji: '💬' },
  { kind: 'YOUTUBE', label: 'YouTube', emoji: '▶️' },
  { kind: 'PEOPLE', label: 'People', emoji: '🗣️' },
  { kind: 'TIRED', label: 'Tired / sleepy', emoji: '😴' },
  { kind: 'HUNGRY', label: 'Hungry', emoji: '🍔' },
  { kind: 'NOISE', label: 'Noise', emoji: '🔊' },
  { kind: 'THOUGHTS', label: 'Wandering mind', emoji: '💭' },
  { kind: 'OTHER', label: 'Other', emoji: '❓' },
];
export const distractionLabel = (k: string) => {
  const d = DISTRACTIONS.find((x) => x.kind === k);
  return d ? `${d.emoji} ${d.label}` : k;
};

const KIND_LABEL: Record<string, string> = { exam: 'Exam plan', revision: 'Revision', playlist: 'Playlist', task: 'Task', dsa: 'DSA' };

/** Hour-by-hour focus curve (personal once enough sessions exist). */
export function EnergyChart({ energy, height = 180 }: { energy: EnergyProfile; height?: number }) {
  const theme = useTheme();
  const hours = Array.from({ length: 18 }, (_, i) => i + 6);
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${Math.round(v * 100)}%` },
      xAxis: { type: 'category', data: hours.map((h) => `${h}`), axisLabel: { interval: 2 } },
      yAxis: { type: 'value', max: 1, axisLabel: { show: false }, splitLine: { show: false } },
      series: [
        {
          type: 'bar',
          barMaxWidth: 14,
          data: hours.map((h) => ({
            value: energy.curve[h],
            itemStyle: { borderRadius: [4, 4, 0, 0], color: energy.peakHours.includes(h) ? theme.palette.success.main : alpha(theme.palette.primary.main, 0.55) },
          })),
        },
      ],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [energy, theme],
  );
  return (
    <Box>
      <Chart option={option} height={height} summary={`Best focus hours: ${energy.peakHours.map((h) => `${h}:00`).join(', ')}`} />
      <Typography variant="caption" color="text.secondary">
        {energy.personalized
          ? `Learned from your last ${energy.sessions} focus sessions. Green = your peak hours (deep work goes here).`
          : `Typical focus curve — becomes personal after 8 focus sessions (you have ${energy.sessions}).`}
      </Typography>
    </Box>
  );
}

/** Editable plan item: a planned block or an unplaced (tray) item. */
interface EditItem {
  id: string;
  key: string;
  title: string;
  minutes: number;
  start: number | null;
  intensity: 'deep' | 'light';
  priority: number;
  kind: string;
  category: DayPlanPreview['blocks'][number]['category'];
  taskId?: string | null;
  topicId?: string | null;
  description?: string | null;
  part?: number;
  parts?: number;
  note?: string | null;
}

/** Placed again after removal: show its split part (if any) instead of the tray reason. */
const originalNote = (x: { part?: number; parts?: number }) => (x.parts && x.parts > 1 ? 'part ' + x.part + '/' + x.parts : null);

/** Preview the generated plan, rearrange it by drag & drop, apply. */
export function PlanDayDialog({ open, onClose, date, mode, title }: { open: boolean; onClose: () => void; date: string; mode: 'full' | 'rest'; title: string }) {
  const toast = useToast();
  const wide = useMediaQuery('(min-width:900px)');
  const [preview, p] = usePreviewDayPlanMutation();
  const [apply, a] = useApplyDayPlanMutation();
  const [data, setData] = useState<DayPlanPreview | null>(null);
  const [items, setItems] = useState<EditItem[]>([]);
  const [history, setHistory] = useState<EditItem[][]>([]);

  const load = () =>
    preview({ date, mode })
      .unwrap()
      .then((d) => {
        setData(d);
        setHistory([]);
        setItems([
          ...d.blocks.map((b, i) => ({ ...b, id: `b${i}`, start: b.start, note: b.parts > 1 ? `part ${b.part}/${b.parts}` : null })),
          ...d.overflow.map((o, i) => ({ ...o, id: `o${i}`, start: null, note: /over daily budget/.test(o.title) ? 'over budget' : "didn't fit" })),
        ]);
      })
      .catch(() => undefined);

  useEffect(() => {
    if (open) {
      setData(null);
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, date, mode]);

  const edit = (next: EditItem[]) => {
    setHistory((h) => [...h.slice(-30), items]);
    setItems(next);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory(history.slice(0, -1));
    setItems(prev);
  };

  const dayStart = data ? data.window.from ?? fromClock(data.window.start) : 420;
  const windowStart = data ? fromClock(data.window.start) : 420;
  const dayEnd = data ? fromClock(data.window.end) : 1350;
  const placed = items.filter((i) => i.start !== null);
  const tray = items.filter((i) => i.start === null);
  const fixed = data?.fixed ?? [];
  const timeline: TimelineBlock[] = [
    ...fixed.map((f, i) => ({ id: `f${i}`, title: f.title, start: f.start, minutes: f.minutes, tone: (f.status === 'DONE' ? 'done' : 'fixed') as TimelineBlock['tone'], locked: true, subtitle: f.status === 'DONE' ? 'done' : 'fixed' })),
    ...placed.map((i) => ({ id: i.id, title: i.title, start: i.start!, minutes: i.minutes, tone: i.intensity, badge: KIND_LABEL[i.kind] ?? i.kind, subtitle: i.note })),
  ];
  const conflicts = findConflicts(timeline);
  const pastBlocks = data?.window.from != null ? placed.filter((i) => i.start! < data.window.from!) : [];
  const chosenMinutes = placed.reduce((s, b) => s + b.minutes, 0);
  const committed = chosenMinutes + (data ? data.totalCommitted - data.plannedMinutes : 0);
  const lateBlocks = placed.filter((i) => i.start! + i.minutes > dayEnd);

  const placeFirstFree = (id: string) => {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    const occupied = timeline.filter((b) => b.id !== id).map((b) => ({ start: b.start, minutes: b.minutes }));
    let start = firstFreeSlot(occupied, it.minutes, dayStart, dayEnd, data?.window ? 5 : 0);
    let minutes = it.minutes;
    if (start === null) {
      // shrink into the largest remaining gap if it is still useful
      for (let m = it.minutes - 5; m >= 20 && start === null; m -= 5) {
        start = firstFreeSlot(occupied, m, dayStart, dayEnd, 5);
        if (start !== null) minutes = m;
      }
    }
    if (start === null) return toast('No free slot left — drag it onto the timeline or remove something', 'warning');
    edit(items.map((x) => (x.id === id ? { ...x, start, minutes, note: originalNote(x) } : x)));
  };

  const submit = async () => {
    if (!data) return;
    const base = new Date(data.dayStartAt).getTime();
    try {
      const r = await apply({
        date: data.date,
        blocks: placed.map(({ key, title: t, start, minutes, kind, category, priority, taskId, topicId, description }) => ({
          key,
          title: t,
          startAt: new Date(base + start! * 60_000).toISOString(),
          minutes,
          kind,
          category,
          priority,
          taskId,
          topicId,
          description,
        })),
        totalCommitted: data.totalCommitted - data.plannedMinutes + chosenMinutes,
      }).unwrap();
      toast(`Day planned: ${r.created} new block${r.created === 1 ? '' : 's'}${r.moved ? `, ${r.moved} task${r.moved === 1 ? '' : 's'} time-blocked` : ''}`);
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const blocking = Boolean(data && committed > data.studyBudget) || conflicts.size > 0 || pastBlocks.length > 0;
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg" fullScreen={!wide} aria-labelledby="plan-title">
      <DialogTitle id="plan-title" sx={{ pb: 1 }}>
        <Stack direction="row" alignItems="center" spacing={1}>
          <Box sx={{ flex: 1 }}>
            {title}
            <Typography variant="body2" color="text.secondary">
              {fmtLongDay(date)}
              {data?.window.from != null ? ` · from ${toClock(data.window.from)}` : data ? ` · ${data.window.start}–${data.window.end}` : ''} · drag blocks to move, drag the bottom edge to resize
            </Typography>
          </Box>
          <Tooltip title="Undo last change">
            <span>
              <IconButton aria-label="Undo" disabled={!history.length} onClick={undo}>
                <UndoRounded />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Start over from a fresh suggestion">
            <IconButton aria-label="Regenerate plan" onClick={() => void load()} disabled={p.isLoading}>
              <RestartAltRounded />
            </IconButton>
          </Tooltip>
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        {p.isError && <ErrorState error={p.error} />}
        {p.isLoading || (!data && !p.isError) ? (
          <Skeleton variant="rounded" height={480} />
        ) : data ? (
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 8 }}>
              <DayTimeline
                blocks={timeline}
                dayStart={windowStart}
                dayEnd={dayEnd}
                nowMinute={data.window.from}
                energy={data.energy.curve}
                peakHours={data.energy.peakHours}
                maxHeight={wide ? 600 : 9999}
                onChange={(id, start, minutes) => edit(items.map((x) => (x.id === id ? { ...x, start, minutes } : x)))}
                onRemove={(id) => edit(items.map((x) => (x.id === id ? { ...x, start: null, note: 'removed' } : x)))}
                onDropTray={(id, start) => edit(items.map((x) => (x.id === id ? { ...x, start: Math.min(start, dayEnd - x.minutes), note: originalNote(x) } : x)))}
                empty={
                  <Typography variant="body2" color="text.secondary" textAlign="center">
                    Nothing to plan — no exam day, tasks, revisions or playlists pending.
                  </Typography>
                }
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Stack spacing={2}>
                <Box>
                  <Typography variant="overline" color="text.secondary">
                    On the timeline
                  </Typography>
                  <Typography sx={{ fontSize: 28, fontWeight: 800, lineHeight: 1.1 }}>{minutesLabel(chosenMinutes)}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {placed.length} blocks · {minutesLabel(data.freeMinutes)} free
                  </Typography>
                  <Box sx={{ mt: 1 }}>
                    <Typography variant="body2">
                      Total commitments: {minutesLabel(committed)} / {minutesLabel(data.studyBudget)} study budget
                    </Typography>
                    <LinearProgress variant="determinate" value={data.studyBudget ? Math.min(100, (committed / data.studyBudget) * 100) : 0} color={committed > data.studyBudget ? 'warning' : 'primary'} sx={{ mt: 0.5 }} aria-label="Study budget" />
                  </Box>
                </Box>
                {conflicts.size > 0 && <Alert severity="error">Some blocks overlap (shown in red). Drag them apart to apply.</Alert>}
                {pastBlocks.length > 0 && <Alert severity="error">{pastBlocks.length} block{pastBlocks.length > 1 ? 's are' : ' is'} in the past — move after {toClock(data.window.from!)}.</Alert>}
                {lateBlocks.length > 0 && <Alert severity="warning">Runs past your day end ({data.window.end}). Fine if you mean it.</Alert>}
                {committed > data.studyBudget && <Alert severity="warning">Over your daily limit. Move blocks to the tray or change availability in Today.</Alert>}
                <TimelineTray
                  items={tray.map((t) => ({ id: t.id, title: t.title.replace(' (over daily budget)', ''), minutes: t.minutes, tone: t.intensity, note: t.note }))}
                  onPlace={placeFirstFree}
                />
                <Divider />
                <EnergyChart energy={data.energy} height={120} />
                <Typography variant="caption" color="text.secondary">
                  ⚡ blue = deep work · 🍃 green = light work · shaded rows = your focus energy. Keyboard: focus a block, ↑/↓ moves 5 min (Shift = 15), Alt+↑/↓ resizes, Delete sends it to the tray.
                </Typography>
              </Stack>
            </Grid>
          </Grid>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Tooltip title={blocking ? 'Fix overlaps / past blocks first' : ''}>
          <span>
            <Button variant="contained" disabled={!data || !placed.length || a.isLoading || blocking} onClick={() => void submit()}>
              {a.isLoading ? 'Applying…' : `Apply ${placed.length} blocks`}
            </Button>
          </span>
        </Tooltip>
      </DialogActions>
    </Dialog>
  );
}

/** Evening shutdown ritual: review → move leftovers → tomorrow's top 3 → journal. */
export function ShutdownDialog({ open, onClose, date, onPlanTomorrow }: { open: boolean; onClose: () => void; date: string; onPlanTomorrow: () => void }) {
  const toast = useToast();
  const q = useShutdownSummaryQuery(date, { skip: !open, refetchOnMountOrArgChange: true });
  const [shutdown, s] = useShutdownMutation();
  const [move, setMove] = useState<Set<string>>(new Set());
  const [top, setTop] = useState(['', '', '']);
  const [f, setF] = useState({ highlights: '', obstacles: '', mood: null as number | null, energy: null as number | null });
  const [done, setDone] = useState(false);
  const d = q.data;
  const initialised = useRef(false);

  // Initialise once per opening — later refetches (e.g. after saving) must not wipe the form or the result screen.
  useEffect(() => {
    if (!open) {
      initialised.current = false;
      return;
    }
    if (!d || initialised.current) return;
    initialised.current = true;
    setDone(false);
    setMove(new Set(d.open.filter((t) => !t.auto).map((t) => t.id)));
    setF({ highlights: d.review?.highlights ?? '', obstacles: d.review?.obstacles ?? '', mood: d.review?.mood ?? null, energy: d.review?.energy ?? null });
    setTop(['', '', '']);
  }, [open, d]);

  const submit = async () => {
    try {
      const r = await shutdown({
        date,
        moveTaskIds: [...move],
        tomorrow: top.map((t) => t.trim()).filter(Boolean),
        highlights: f.highlights || null,
        obstacles: f.obstacles || null,
        mood: f.mood,
        energy: f.energy,
      }).unwrap();
      toast(`Day closed · ${r.moved} moved to tomorrow${r.createdForTomorrow ? ` · ${r.createdForTomorrow} top priorities set` : ''}`);
      setDone(true);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const ownOpen = d?.open.filter((t) => !t.auto) ?? [];
  const autoOpen = d?.open.filter((t) => t.auto) ?? [];
  const pct = d?.plannedMinutes ? Math.round((d.focusMinutes / d.plannedMinutes) * 100) : null;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="shutdown-title">
      <DialogTitle id="shutdown-title">{done ? 'Day closed 🌙' : 'Shut down your day'}</DialogTitle>
      <DialogContent dividers>
        {q.isLoading || !d ? (
          q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <Skeleton variant="rounded" height={280} />
        ) : done ? (
          <Stack spacing={2} alignItems="flex-start">
            <Typography>Good work today. Tomorrow is ready for you — want to time-block it now so the morning starts with zero decisions?</Typography>
            <Button
              variant="contained"
              onClick={() => {
                onClose();
                onPlanTomorrow();
              }}
            >
              Plan tomorrow now
            </Button>
          </Stack>
        ) : (
          <Stack spacing={2.5}>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.5 }}>
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Focused
                </Typography>
                <Typography sx={{ fontWeight: 800, fontSize: 22 }}>{minutesLabel(d.focusMinutes)}</Typography>
                {d.plannedMinutes ? (
                  <Typography variant="caption" color={pct! >= 80 ? 'success.main' : 'text.secondary'}>
                    {pct}% of {minutesLabel(d.plannedMinutes)} planned
                  </Typography>
                ) : null}
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Tasks done
                </Typography>
                <Typography sx={{ fontWeight: 800, fontSize: 22 }}>{d.done.length}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {d.open.length} still open
                </Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Learning
                </Typography>
                <Typography sx={{ fontWeight: 800, fontSize: 22 }}>{d.counts.revisionsDone + d.counts.topicsCompleted + d.counts.videosWatched + d.counts.problemsSolved}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {d.counts.videosWatched} videos · {d.counts.revisionsDone} reviews · {d.counts.problemsSolved} DSA
                </Typography>
              </Box>
            </Box>
            {d.distractions.length > 0 && (
              <Typography variant="body2" color="text.secondary">
                Distractions today: {d.distractions.map((x) => `${distractionLabel(x.kind)} ×${x.count}`).join(' · ')}
              </Typography>
            )}

            <Box>
              <Typography variant="subtitle2">1. Leftovers — move to tomorrow?</Typography>
              {ownOpen.length === 0 && autoOpen.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Nothing left open. 🎉
                </Typography>
              ) : (
                <List dense disablePadding>
                  {ownOpen.map((t) => (
                    <ListItem key={t.id} disableGutters>
                      <Checkbox
                        size="small"
                        checked={move.has(t.id)}
                        onChange={(e) => {
                          const n = new Set(move);
                          if (e.target.checked) n.add(t.id);
                          else n.delete(t.id);
                          setMove(n);
                        }}
                        inputProps={{ 'aria-label': `Move ${t.title} to tomorrow` }}
                      />
                      <ListItemText primary={t.title} secondary={[t.overdue && 'overdue', t.estimatedMinutes && minutesLabel(t.estimatedMinutes)].filter(Boolean).join(' · ') || undefined} />
                    </ListItem>
                  ))}
                </List>
              )}
              {autoOpen.length > 0 && (
                <Typography variant="caption" color="text.secondary">
                  {autoOpen.length} auto-planned block{autoOpen.length > 1 ? 's' : ''} (exam/revision/playlist) will be re-planned tomorrow automatically.
                </Typography>
              )}
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                2. Tomorrow’s top 3
              </Typography>
              <Stack spacing={1}>
                {top.map((v, i) => (
                  <TextField key={i} size="small" placeholder={['Most important thing', 'Second priority', 'Third priority'][i]} value={v} onChange={(e) => setTop(top.map((x, j) => (j === i ? e.target.value : x)))} slotProps={{ htmlInput: { 'aria-label': `Tomorrow priority ${i + 1}` } }} />
                ))}
              </Stack>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                3. Reflect
              </Typography>
              <Stack spacing={1.5}>
                <TextField label="What went well?" multiline minRows={2} value={f.highlights} onChange={(e) => setF({ ...f, highlights: e.target.value })} />
                <TextField label="What got in the way?" multiline minRows={1} value={f.obstacles} onChange={(e) => setF({ ...f, obstacles: e.target.value })} />
                <Stack direction="row" spacing={4}>
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      Mood
                    </Typography>
                    <Rating value={f.mood} onChange={(_, v) => setF({ ...f, mood: v })} aria-label="Mood" />
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      Energy
                    </Typography>
                    <Rating value={f.energy} onChange={(_, v) => setF({ ...f, energy: v })} aria-label="Energy" />
                  </Box>
                </Stack>
              </Stack>
            </Box>
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>{done ? 'Close' : 'Cancel'}</Button>
        {!done && (
          <Button variant="contained" disabled={!d || s.isLoading} onClick={() => void submit()}>
            {s.isLoading ? 'Closing…' : 'Shut down day'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
