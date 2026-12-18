import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  LinearProgress,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRounded from '@mui/icons-material/ExpandLessRounded';
import SkipNextRounded from '@mui/icons-material/SkipNextRounded';
import EventRepeatRounded from '@mui/icons-material/EventRepeatRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import TuneRounded from '@mui/icons-material/TuneRounded';
import TodayRounded from '@mui/icons-material/TodayRounded';
import {
  useAddExamRestMutation,
  useCheckpointTestMutation,
  useCreateTestMutation,
  useExamPlanQuery,
  useReschedulePlanMutation,
  useStartAttemptMutation,
  useUpdatePlanDayMutation,
  useUpdatePlanSettingsMutation,
} from '../../api/endpoints';
import type { PlanDayView, RescheduleResult } from '../../api/types';
import { apiError, errorMessage } from '../../api/base';
import { ErrorState, LoadingList, StatCard, useToast } from '../ui';
import { MASTERY_META, MasteryChip, SourceChip } from './Mastery';
import { fmtDate, minutesLabel, relativeDay } from '../../lib/format';

const PHASE: Record<string, { label: string; color: 'primary' | 'warning' | 'success' | 'info' }> = {
  learning: { label: 'Learning', color: 'primary' },
  checkpoint: { label: 'Checkpoint', color: 'warning' },
  final: { label: 'Final revision', color: 'success' },
};
const SESSION_EMOJI: Record<string, string> = {
  diagnostic: '🧭',
  concept: '📘',
  examples: '✏️',
  mcq: '📝',
  revision: '🔁',
  mistakes: '🧾',
  general: '🌐',
  test: '🧪',
  mock: '🧪',
  analysis: '🔍',
  backlog: '⏪',
};

function useStartTest() {
  const [start] = useStartAttemptMutation();
  const navigate = useNavigate();
  const toast = useToast();
  return async (testId: string) => {
    try {
      const a = await start(testId).unwrap();
      navigate(`/exam/attempt/${a.id}`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
}

function DayCard({ d, today, diagnosticDone }: { d: PlanDayView; today: string; diagnosticDone: boolean }) {
  const theme = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(d.isToday);
  const [update] = useUpdatePlanDayMutation();
  const [checkpointTest, ct] = useCheckpointTestMutation();
  const [createTest, c] = useCreateTestMutation();
  const startTest = useStartTest();
  const late = d.status === 'PENDING' && d.date < today;
  const phase = PHASE[d.phase ?? 'learning'];

  const runCheckpoint = async () => {
    try {
      const t = d.checkpointTest?.testId ?? (await checkpointTest(d.id).unwrap()).id;
      await startTest(t);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const runTest = async (type: 'DIAGNOSTIC' | 'FULL_MOCK') => {
    try {
      const t = await createTest({ type }).unwrap();
      await startTest(t.id);
    } catch (e) {
      const err = apiError(e);
      if (err?.code === 'INSUFFICIENT_QUESTIONS' && type === 'FULL_MOCK') {
        toast('Full mocks need 80 technical + 20 general REVIEWED questions. Review drafts in the Question bank first.', 'warning');
        navigate('/exam?tab=bank');
      } else toast(errorMessage(e), 'error');
    }
  };

  return (
    <Card
      id={`plan-day-${d.dayNumber}`}
      sx={{
        p: 1.75,
        borderColor: d.isToday ? 'primary.main' : late ? alpha(theme.palette.warning.main, 0.6) : undefined,
        borderWidth: d.isToday ? 2 : 1,
        bgcolor: d.isToday ? alpha(theme.palette.primary.main, 0.05) : undefined,
        opacity: d.status === 'SKIPPED' ? 0.6 : 1,
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <Checkbox
          checked={d.status === 'DONE'}
          disabled={d.status === 'SKIPPED'}
          onChange={(e) => update({ id: d.id, status: e.target.checked ? 'DONE' : 'PENDING' }).unwrap().catch((err) => toast(errorMessage(err), 'error'))}
          inputProps={{ 'aria-label': `Day ${d.dayNumber} done` }}
          sx={{ mt: -0.5 }}
        />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="caption" sx={{ fontWeight: 800 }} color={d.isToday ? 'primary' : 'text.secondary'}>
              DAY {d.dayNumber}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {fmtDate(d.date, true)} · {relativeDay(d.date, today)}
            </Typography>
            <Chip size="small" color={phase.color} variant="outlined" label={d.checkpoint ? `Checkpoint ${d.checkpoint}` : d.kind === 'mock' ? 'Full mock' : d.kind === 'diagnostic' ? 'Diagnostic + learning' : phase.label} sx={{ height: 20 }} />
            {late && <Chip size="small" color="warning" label="missed" sx={{ height: 20 }} />}
            {d.status === 'SKIPPED' && <Chip size="small" label="moved / skipped" sx={{ height: 20 }} />}
            {d.customized && <Chip size="small" variant="outlined" label="edited by you" sx={{ height: 20 }} />}
          </Stack>
          <Typography sx={{ fontWeight: 700, mt: 0.25, textDecoration: d.status === 'DONE' ? 'line-through' : 'none' }}>{d.title}</Typography>
          {d.objective && (
            <Typography variant="body2" color="text.secondary">
              {d.objective}
            </Typography>
          )}
          {d.notes && (
            <Typography variant="caption" color="warning.main" component="div">
              {d.notes}
            </Typography>
          )}
          {(d.topics.length > 0 || d.backlog.length > 0) && (
            <Stack spacing={0.5} sx={{ mt: 1 }}>
              {[...d.topics, ...d.backlog].map((t) => (
                <Stack key={t.id} direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {t.carriedFromDay ? `⏪ ${t.title}` : t.title}
                  </Typography>
                  <MasteryChip state={t.mastery} accuracy={t.masteryAccuracy} answered={t.masteryAnswered} />
                  <SourceChip provenance={t.provenance} verified={t.officiallyVerified} />
                  {t.difficulty && <Chip size="small" variant="outlined" label={t.difficulty.toLowerCase()} sx={{ height: 20, fontSize: 11 }} />}
                  {t.estimatedMinutes && (
                    <Typography variant="caption" color="text.secondary">
                      ~{minutesLabel(t.estimatedMinutes)} study
                    </Typography>
                  )}
                  {t._count.questions === 0 && (
                    <Tooltip title="No questions in your bank for this topic yet — mastery cannot be measured until you add or import some.">
                      <Chip size="small" variant="outlined" color="default" label="no MCQs yet" sx={{ height: 20, fontSize: 11 }} />
                    </Tooltip>
                  )}
                  {t.carriedFromDay && (
                    <Typography variant="caption" color="warning.main">
                      from Day {t.carriedFromDay}
                    </Typography>
                  )}
                </Stack>
              ))}
            </Stack>
          )}
          {d.general && (
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
              🌐 General: {d.generalTitles.join(' · ')}
            </Typography>
          )}
          {d.revisionTopicCount > 0 && (
            <Typography variant="caption" color="text.secondary" component="div">
              🔁 {d.revisionTopicCount} topics to revise
            </Typography>
          )}

          <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
            <Button size="small" component={RouterLink} to={`/exam?tab=tutor&day=${d.dayNumber}`}>Study workspace</Button>
            {d.kind === 'diagnostic' && !diagnosticDone && d.status === 'PENDING' && (
              <Button size="small" variant="contained" startIcon={<PlayArrowRounded />} disabled={c.isLoading} onClick={() => void runTest('DIAGNOSTIC')}>
                Start diagnostic (50 Q)
              </Button>
            )}
            {d.phase === 'checkpoint' && d.status !== 'SKIPPED' && (
              <Button size="small" variant={d.checkpointTest?.attempt?.status === 'SUBMITTED' ? 'outlined' : 'contained'} startIcon={<PlayArrowRounded />} disabled={ct.isLoading} onClick={() => void runCheckpoint()}>
                {d.checkpointTest?.attempt?.status === 'SUBMITTED' ? 'Retake cumulative test' : d.checkpointTest?.attempt ? 'Resume cumulative test' : 'Start cumulative test'}
              </Button>
            )}
            {d.checkpointTest?.attempt?.status === 'SUBMITTED' && (
              <Button size="small" onClick={() => navigate(`/exam/results/${d.checkpointTest!.attempt!.id}`)}>
                Last score {d.checkpointTest.attempt.score}/{d.checkpointTest.attempt.maxScore}
              </Button>
            )}
            {d.kind === 'mock' && d.status === 'PENDING' && (
              <Button size="small" variant="contained" startIcon={<PlayArrowRounded />} disabled={c.isLoading} onClick={() => void runTest('FULL_MOCK')}>
                Start full mock
              </Button>
            )}
            <Button size="small" endIcon={open ? <ExpandLessRounded /> : <ExpandMoreRounded />} onClick={() => setOpen(!open)}>
              {minutesLabel(d.breakdown.totalMinutes)} plan{d.breakdown.mcqTarget ? ` · ${d.breakdown.mcqTarget} MCQs` : ''}
            </Button>
          </Stack>
          <Collapse in={open} unmountOnExit>
            <Stack spacing={0.75} sx={{ mt: 1, pl: 1, borderLeft: 2, borderColor: 'divider' }}>
              {d.breakdown.sessions.map((s, i) => (
                <Box key={i}>
                  <Stack direction="row" spacing={1} alignItems="baseline">
                    <Typography variant="body2" sx={{ width: 52, flexShrink: 0, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      {minutesLabel(s.minutes)}
                    </Typography>
                    <Typography variant="body2">
                      {SESSION_EMOJI[s.kind] ?? '•'} {s.title}
                    </Typography>
                  </Stack>
                  {s.items && s.items.length > 0 && (
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ pl: 7.5 }}>
                      {s.items.join(' · ')}
                    </Typography>
                  )}
                  {s.note && (
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ pl: 7.5, fontStyle: 'italic' }}>
                      {s.note}
                    </Typography>
                  )}
                </Box>
              ))}
              {d.breakdown.overflowMinutes > 0 && (
                <Typography variant="caption" color="warning.main">
                  Estimated study time exceeds today’s budget by {minutesLabel(d.breakdown.overflowMinutes)} — finish it on the next checkpoint day.
                </Typography>
              )}
            </Stack>
          </Collapse>
        </Box>
        <Tooltip title={d.status === 'SKIPPED' ? 'Unskip' : 'Skip day'}>
          <IconButton size="small" aria-label={`Skip day ${d.dayNumber}`} onClick={() => update({ id: d.id, status: d.status === 'SKIPPED' ? 'PENDING' : 'SKIPPED' })}>
            <SkipNextRounded fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
    </Card>
  );
}

function SettingsDialog({ open, onClose, view }: { open: boolean; onClose: () => void; view: { planStart: string | null; budget: number; examDate: string | null; today: string; masteryThreshold: number; restDates: string[] } }) {
  const toast = useToast();
  const [save, s] = useUpdatePlanSettingsMutation();
  const [rest, restStatus] = useAddExamRestMutation();
  const [f, setF] = useState({ startDate: '', dailyMinutes: 210, examDate: '', masteryThreshold: 85 });
  const [pause, setPause] = useState({ from: '', to: '' });
  useEffect(() => {
    if (open) setF({ startDate: view.planStart ?? view.today, dailyMinutes: view.budget, examDate: view.examDate ?? '', masteryThreshold: view.masteryThreshold });
  }, [open, view]);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Plan settings</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField type="date" label="Preparation start (first unfinished day)" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} helperText="Completed days keep their dates; the rest move together." />
          <TextField type="number" label="Daily study time (minutes)" value={f.dailyMinutes} onChange={(e) => setF({ ...f, dailyMinutes: Number(e.target.value) })} slotProps={{ htmlInput: { min: 60, max: 720, step: 15 } }} helperText="Every day’s sessions are re-proportioned to this budget (default 210)." />
          <TextField type="date" label="Target exam date" value={f.examDate} onChange={(e) => setF({ ...f, examDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} helperText="Not in the supplied notice — set it when officially announced." />
          <TextField type="number" label="Mastery accuracy threshold (%)" value={f.masteryThreshold} onChange={(e) => setF({ ...f, masteryThreshold: Number(e.target.value) })} slotProps={{ htmlInput: { min: 60, max: 100 } }} />
          <Typography variant="subtitle2">Add a rest period</Typography>
          <TextField type="date" label="Rest from" value={pause.from} onChange={(e) => setPause({ ...pause, from: e.target.value })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: view.today } }} />
          <TextField type="date" label="Rest through" value={pause.to} onChange={(e) => setPause({ ...pause, to: e.target.value })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: pause.from || view.today } }} />
          <Button disabled={!pause.from || restStatus.isLoading} onClick={() => void rest({ from: pause.from, to: pause.to || pause.from }).unwrap().then((result) => {
            toast(`Rest period saved. ${result.moved} pending days moved.`, 'success');
            setPause({ from: '', to: '' });
          }).catch((error) => toast(errorMessage(error), 'error'))}>Add rest period</Button>
          {view.restDates.length > 0 && <Typography variant="caption">Upcoming rest dates · {view.restDates.filter((d) => d >= view.today).slice(0, 10).map((d) => fmtDate(d)).join(', ') || 'None'}</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={s.isLoading || f.dailyMinutes < 60}
          onClick={() =>
            save({
              ...(f.startDate && f.startDate !== view.planStart ? { startDate: f.startDate } : {}),
              ...(f.dailyMinutes !== view.budget ? { dailyMinutes: f.dailyMinutes } : {}),
              ...((f.examDate || null) !== view.examDate ? { examDate: f.examDate || null } : {}),
              ...(f.masteryThreshold !== view.masteryThreshold ? { masteryThreshold: f.masteryThreshold } : {}),
            })
              .unwrap()
              .then((r) => {
                toast(r.examBufferDays !== null && r.examBufferDays < 0 ? `Saved — plan ends ${-r.examBufferDays} days AFTER the exam` : 'Plan settings saved', r.examBufferDays !== null && r.examBufferDays < 0 ? 'warning' : 'success');
                onClose();
              })
              .catch((e) => toast(apiError(e)?.code === 'VALIDATION_ERROR' && !apiError(e)?.fieldErrors ? 'Nothing changed' : errorMessage(e), 'error'))
          }
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function RescheduleDialog({ open, onClose, view }: { open: boolean; onClose: () => void; view: { days: PlanDayView[]; planEnd: string | null; examDate: string | null } }) {
  const toast = useToast();
  const [run, r] = useReschedulePlanMutation();
  const [strategy, setStrategy] = useState<'absorb' | 'shift'>('absorb');
  const [preview, setPreview] = useState<RescheduleResult | null>(null);
  const [previewError, setPreviewError] = useState('');
  useEffect(() => {
    if (!open) return;
    let current = true;
    setPreview(null);
    setPreviewError('');
    void run({ strategy, apply: false }).unwrap().then((result) => {
      if (current) setPreview(result);
    }).catch((error) => {
      if (current) setPreviewError(errorMessage(error));
    });
    return () => { current = false; };
  }, [open, strategy, run]);
  const title = (id: string) => view.days.find((d) => d.id === id)?.title ?? '';
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Reschedule missed days</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <ToggleButtonGroup exclusive size="small" value={strategy} onChange={(_, v) => v && setStrategy(v)} aria-label="Strategy">
            <ToggleButton value="absorb">Use checkpoint days (recommended)</ToggleButton>
            <ToggleButton value="shift">Shift the plan</ToggleButton>
          </ToggleButtonGroup>
          <Typography variant="body2" color="text.secondary">
            {strategy === 'absorb'
              ? 'Each missed learning day’s topics move into the next checkpoint day (which reserves time for backlog). The end date stays the same. Missed days stay in history, marked as moved.'
              : 'All unfinished days move forward so the earliest starts today. Completed days keep their dates. The end date moves later.'}
          </Typography>
          {previewError ? (
            <Alert severity="error">{previewError}</Alert>
          ) : !preview ? (
            <LoadingList rows={3} />
          ) : preview.strategy === 'none' ? (
            <Alert severity="success">No missed days — you are on schedule.</Alert>
          ) : (
            <>
              {preview.absorbed.map((a) => (
                <Typography key={a.dayId} variant="body2">
                  Day {a.dayNumber} ({title(a.dayId)}) → Checkpoint on Day {a.intoDayNumber}
                </Typography>
              ))}
              {preview.shifts.length > 0 && (
                <Typography variant="body2">
                  {preview.shifts.length} days move: first {fmtDate(preview.shifts[0].from)} → {fmtDate(preview.shifts[0].to)}
                </Typography>
              )}
              <Alert severity={view.examDate && preview.newEndDate && preview.newEndDate > view.examDate ? 'error' : 'info'}>
                Plan will end on {fmtDate(preview.newEndDate)}
                {view.examDate ? ` (exam: ${fmtDate(view.examDate)})` : ''}.
              </Alert>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!preview || preview.strategy === 'none' || r.isLoading}
          onClick={() =>
            run({ strategy, apply: true })
              .unwrap()
              .then((x) => {
                toast(x.absorbed.length ? `${x.absorbed.length} day(s) moved into checkpoints` : 'Plan shifted');
                onClose();
              })
              .catch((e) => toast(errorMessage(e), 'error'))
          }
        >
          Apply
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function PlanPanel({ today }: { roadmapId: string; today: string }) {
  const q = useExamPlanQuery();
  const [params] = useSearchParams();
  const [phase, setPhase] = useState<'all' | 'learning' | 'checkpoint' | 'final'>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reschedOpen, setReschedOpen] = useState(false);
  const scrolled = useRef(false);
  const v = q.data;
  const days = useMemo(() => (v?.days ?? []).filter((d) => phase === 'all' || d.phase === phase), [v, phase]);

  useEffect(() => {
    if (!v || scrolled.current || params.get('day')) return;
    scrolled.current = true;
    const t = v.days.find((d) => d.isToday);
    if (t) setTimeout(() => document.getElementById(`plan-day-${t.dayNumber}`)?.scrollIntoView({ block: 'center' }), 200);
  }, [v, params]);

  if (q.isLoading) return <LoadingList rows={10} />;
  if (q.isError || !v) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const done = v.days.filter((d) => d.status === 'DONE').length;
  const totalTopics = Object.values(v.mastery).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <Box>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, mb: 2 }}>
        <StatCard label="Plan progress" value={`${done}/60`} hint={`${v.structure.learning} learning · ${v.structure.checkpoint} checkpoints · ${v.structure.final} final`} progress={(done / 60) * 100} />
        <StatCard label="Daily budget" value={minutesLabel(v.budget)} hint="sessions scale to this" color="info" />
        <StatCard
          label="Exam buffer"
          value={v.examBufferDays === null ? '—' : `${v.examBufferDays}d`}
          hint={v.examDate ? `plan ends ${fmtDate(v.planEnd)} · exam ${fmtDate(v.examDate)}` : 'set the exam date when announced'}
          color={v.examBufferDays !== null && v.examBufferDays < 0 ? 'error' : 'success'}
        />
        <StatCard label="Mastered" value={`${v.mastery.MASTERED ?? 0}/${totalTopics}`} hint="from test performance" color="success" progress={totalTopics ? ((v.mastery.MASTERED ?? 0) / totalTopics) * 100 : 0} />
      </Box>

      <Card sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
          <Box sx={{ flex: 1 }}>
            <Typography variant="body2" sx={{ mb: 0.75 }}>
              Topic mastery (decided by your test answers, not checkboxes)
            </Typography>
            <Box sx={{ display: 'flex', height: 10, borderRadius: 99, overflow: 'hidden', bgcolor: 'action.hover' }} role="img" aria-label="Mastery distribution">
              {(['MASTERED', 'PRACTICE_PENDING', 'LEARNING', 'REVISION_REQUIRED'] as const).map((k) => {
                const n = v.mastery[k] ?? 0;
                const color = { MASTERED: 'success.main', PRACTICE_PENDING: 'warning.main', LEARNING: 'info.main', REVISION_REQUIRED: 'error.main' }[k];
                return n ? <Box key={k} sx={{ width: `${(n / totalTopics) * 100}%`, bgcolor: color }} title={`${MASTERY_META[k].label}: ${n}`} /> : null;
              })}
            </Box>
            <Stack direction="row" spacing={1.5} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
              {(Object.keys(MASTERY_META) as (keyof typeof MASTERY_META)[]).map((k) => (
                <Typography key={k} variant="caption" color="text.secondary">
                  {MASTERY_META[k].label}: <strong>{v.mastery[k] ?? 0}</strong>
                </Typography>
              ))}
              <Typography variant="caption" color="text.secondary">
                · coverage: {v.coverage.technicalScheduled}/{v.coverage.technicalTopics} technical topics scheduled
              </Typography>
            </Stack>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button variant="outlined" startIcon={<TuneRounded />} onClick={() => setSettingsOpen(true)}>
              Plan settings
            </Button>
            <Button variant={v.missedDays ? 'contained' : 'outlined'} color={v.missedDays ? 'warning' : 'primary'} startIcon={<EventRepeatRounded />} onClick={() => setReschedOpen(true)}>
              {v.missedDays ? `Reschedule ${v.missedDays} missed` : 'Reschedule'}
            </Button>
          </Stack>
        </Stack>
        {!v.diagnosticDone && (
          <Alert severity="info" sx={{ mt: 2 }}>
            Take the 50-question diagnostic (Day 1) first — it sets your baseline so daily MCQ targets can adapt.
          </Alert>
        )}
        {v.examBufferDays !== null && v.examBufferDays < 0 && (
          <Alert severity="error" sx={{ mt: 2 }}>
            The plan ends {-v.examBufferDays} days after your exam date. Move the start date earlier or rely on the checkpoint strategy to stay on track.
          </Alert>
        )}
      </Card>

      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
        <ToggleButtonGroup exclusive size="small" value={phase} onChange={(_, x) => x && setPhase(x)} aria-label="Phase filter">
          <ToggleButton value="all">All 60</ToggleButton>
          <ToggleButton value="learning">Learning (40)</ToggleButton>
          <ToggleButton value="checkpoint">Checkpoints (6)</ToggleButton>
          <ToggleButton value="final">Final (14)</ToggleButton>
        </ToggleButtonGroup>
        <Button size="small" startIcon={<TodayRounded />} onClick={() => document.getElementById(`plan-day-${v.days.find((d) => d.isToday)?.dayNumber}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })} disabled={!v.days.some((d) => d.isToday)}>
          Jump to today
        </Button>
        <Box sx={{ flex: 1 }} />
        <Typography variant="caption" color="text.secondary">
          Reviews after completing a topic: 1, 3, 7, 15, 30 days
        </Typography>
      </Stack>

      <Grid container spacing={1.25}>
        {days.map((d) => (
          <Grid key={d.id} size={12}>
            <DayCard d={d} today={today} diagnosticDone={v.diagnosticDone} />
          </Grid>
        ))}
      </Grid>
      <LinearProgress variant="determinate" value={(done / 60) * 100} sx={{ mt: 2 }} aria-label="Plan completion" />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} view={v} />
      {reschedOpen && <RescheduleDialog open onClose={() => setReschedOpen(false)} view={v} />}
    </Box>
  );
}
