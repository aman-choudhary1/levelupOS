import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, Button, Card, Chip, Grid, IconButton, LinearProgress, List, ListItem, ListItemText, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import PauseRounded from '@mui/icons-material/PauseRounded';
import StopRounded from '@mui/icons-material/StopRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import SelfImprovementRounded from '@mui/icons-material/SelfImprovementRounded';
import { addDays } from '@levelup/shared';
import {
  useActiveSessionQuery,
  useDeleteSessionMutation,
  useFinishSessionMutation,
  useMeQuery,
  usePauseSessionMutation,
  useResumeSessionMutation,
  useSessionsInRangeQuery,
  useSettingsQuery,
  useStartSessionMutation,
  useUpdateTaskMutation,
  useLogDistractionMutation,
  useDeleteDistractionMutation,
  useDistractionsQuery,
} from '../api/endpoints';
import { errorMessage } from '../api/base';
import { EmptyState, PageHeader, QueryState, SectionCard, StatCard, useConfirm, useToast } from '../components/ui';
import { TopicPicker } from '../components/TopicPicker';
import { DISTRACTIONS, distractionLabel } from '../components/productivity';
import { clock, fmtDateTime, minutesLabel, todayIso } from '../lib/format';
import { openQuickAdd, useAppDispatch } from '../store';

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.15, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
  } catch {
    /* audio unavailable */
  }
}
function notify(body: string) {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('LevelUp OS', { body });
}

export default function FocusPage() {
  const theme = useTheme();
  const me = useMeQuery();
  const settings = useSettingsQuery();
  const prefs = settings.data?.preferences;
  const tz = me.data?.user.timezone ?? 'Asia/Kolkata';
  const today = todayIso(tz);
  const active = useActiveSessionQuery();
  const [start, s] = useStartSessionMutation();
  const [pause] = usePauseSessionMutation();
  const [resume] = useResumeSessionMutation();
  const [finish] = useFinishSessionMutation();
  const [remove] = useDeleteSessionMutation();
  const [updateTask] = useUpdateTaskMutation();
  const [logDistraction] = useLogDistractionMutation();
  const [deleteDistraction] = useDeleteDistractionMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const dispatch = useAppDispatch();
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState<'POMODORO' | 'FOCUS'>('POMODORO');
  const [label, setLabel] = useState(params.get('goal')?.slice(0,160) ?? '');
  const [result,setResult] = useState('');
  const [reflection,setReflection] = useState('');
  const [quiet,setQuiet] = useState(false);
  const notes = [result && 'Outcome: '+result,reflection].filter(Boolean).join('\n') || undefined;
  const resetReflection = () => { setQuiet(false); setResult(''); setReflection(''); };
  const [topicId, setTopicId] = useState<string | null>(null);
  const [category, setCategory] = useState('STUDY');
  const [now, setNow] = useState(Date.now());
  const [breakUntil, setBreakUntil] = useState<number | null>(null);
  const fetchedAt = useRef(Date.now());
  const finishing = useRef(false);
  const todayDistractions = useDistractionsQuery({ from: today, to: today });
  const week = useSessionsInRangeQuery({ from: addDays(today, -6), to: today });

  const session = active.data;
  useEffect(() => {
    fetchedAt.current = Date.now();
    finishing.current = false;
  }, [session]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const elapsed = session ? session.elapsedSeconds + (session.status === 'ACTIVE' ? Math.floor((now - fetchedAt.current) / 1000) : 0) : 0;
  const planned = session?.plannedSeconds ?? null;
  const remaining = planned ? planned - elapsed : null;

  const doStart = async (kind: 'POMODORO' | 'FOCUS' = mode) => {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
      await start({ kind, label: label || null, topicId, category, plannedMinutes: kind === 'POMODORO' ? prefs?.pomodoroFocusMinutes ?? 25 : null }).unwrap();
      setBreakUntil(null);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  // Deep link from dashboard: /focus?start=1 starts immediately (if nothing is running).
  useEffect(() => {
    if (params.get('start') === '1' && active.isSuccess && !active.data && !s.isLoading) {
      setParams({}, { replace: true });
      void doStart('FOCUS');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, active.isSuccess, active.data]);

  // Pomodoro completion → record session, chime, start break countdown.
  useEffect(() => {
    if (session?.status === 'ACTIVE' && remaining !== null && remaining <= 0 && !finishing.current) {
      finishing.current = true;
      void finish({ id: session.id, notes }).unwrap().then(() => {
        resetReflection();
        beep();
        notify('Pomodoro complete — take a break.');
        toast(`Pomodoro complete · ${minutesLabel(Math.round(elapsed / 60))} logged`);
        setBreakUntil(Date.now() + (prefs?.pomodoroBreakMinutes ?? 5) * 60_000);
      }).catch(e => toast(errorMessage(e), 'error'));
    }
  }, [remaining, session, finish, toast, elapsed, prefs?.pomodoroBreakMinutes, notes]);

  useEffect(() => {
    if (breakUntil && now >= breakUntil) {
      setBreakUntil(null);
      beep();
      notify('Break over — ready for the next focus block?');
    }
  }, [now, breakUntil]);

  const sessions = week.data ?? [];
  const todaySessions = sessions.filter((x) => x.status === 'FINISHED' && new Date(x.startedAt).toLocaleDateString('en-CA', { timeZone: tz }) === today);
  const todayMin = Math.round(todaySessions.reduce((a, x) => a + x.activeSeconds, 0) / 60);
  const weekMin = Math.round(sessions.filter((x) => x.status === 'FINISHED').reduce((a, x) => a + x.activeSeconds, 0) / 60);
  const pomodoros = todaySessions.filter((x) => x.kind === 'POMODORO').length;
  const dailyTarget = me.data?.user.dailyMinutes ?? 0;

  const display = session ? (remaining !== null ? clock(Math.max(0, remaining)) : clock(elapsed)) : breakUntil ? clock((breakUntil - now) / 1000) : clock((prefs?.pomodoroFocusMinutes ?? 25) * 60);
  const ringPct = session && planned ? Math.min(100, (elapsed / planned) * 100) : breakUntil ? 100 - ((breakUntil - now) / ((prefs?.pomodoroBreakMinutes ?? 5) * 60_000)) * 100 : 0;
  const ringColor = breakUntil ? theme.palette.success.main : session?.status === 'PAUSED' ? theme.palette.warning.main : theme.palette.primary.main;

  return (
    <Box>
      <PageHeader eyebrow="Deep work" title="Focus" subtitle="Pomodoro or open-ended focus. Timers live on the server — refresh or switch devices without losing time." actions={<Button startIcon={<AddRounded />} variant="outlined" onClick={() => dispatch(openQuickAdd('session'))}>Log time manually</Button>} />
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Card sx={{ ...(quiet && session ? {position:'fixed',inset:0,zIndex:theme.zIndex.modal - 1,overflow:'auto',borderRadius:0} : {}), p: { xs: 3, md: 4 }, textAlign: 'center' }}>
            <Box sx={{ position: 'relative', width: 260, height: 260, mx: 'auto', mb: 3 }}>
              <svg viewBox="0 0 100 100" width="260" height="260" aria-hidden>
                <circle cx="50" cy="50" r="45" fill="none" stroke={alpha(theme.palette.text.primary, 0.08)} strokeWidth="5" />
                <circle cx="50" cy="50" r="45" fill="none" stroke={ringColor} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(ringPct / 100) * 282.7} 282.7`} transform="rotate(-90 50 50)" style={{ transition: 'stroke-dasharray 1s linear' }} />
              </svg>
              <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
                <Box>
                  <Typography sx={{ fontSize: 52, fontWeight: 800, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} aria-live="polite" role="timer">
                    {display}
                  </Typography>
                  <Typography color="text.secondary" variant="body2">
                    {session ? (session.status === 'PAUSED' ? 'Paused' : remaining !== null ? 'Pomodoro' : 'Focus · elapsed') : breakUntil ? 'Break' : 'Ready'}
                  </Typography>
                </Box>
              </Box>
            </Box>
            {session ? (
              <Stack spacing={2} alignItems="center">
                <Typography sx={{ fontWeight: 600 }}>{session.label ?? session.topic?.title ?? 'Focus session'}</Typography>
                {session.topic && <Chip size="small" label={session.topic.title} />}
                <Stack direction="row" spacing={1.5}>
                  {session.status === 'ACTIVE' ? (
                    <Button size="large" variant="outlined" startIcon={<PauseRounded />} onClick={() => pause(session.id)}>
                      Pause
                    </Button>
                  ) : (
                    <Button size="large" variant="outlined" startIcon={<PlayArrowRounded />} onClick={() => resume(session.id)}>
                      Resume
                    </Button>
                  )}
                  <Button
                    size="large"
                    variant="contained"
                    color="success"
                    startIcon={<StopRounded />}
                    onClick={async () => {
                      const task = session.task;
                      try { await finish({ id: session.id, notes }).unwrap(); resetReflection(); } catch (e) { toast(errorMessage(e),'error'); return; }
                      toast(
                        `Saved ${minutesLabel(Math.round(elapsed / 60))} of focus`,
                        'success',
                        task ? { label: 'Mark task done', onClick: () => void updateTask({ id: task.id, status: 'DONE' }).unwrap().then(() => toast('Task done ✔')) } : undefined,
                      );
                    }}
                  >
                    Finish & save
                  </Button>
                </Stack>
                <Button onClick={()=>setQuiet(!quiet)}>{quiet?'Exit quiet mode':'Quiet mode'}</Button>
                <TextField fullWidth select label="Outcome before finishing" value={result} onChange={e=>setResult(e.target.value)}>
                  {['Achieved','Partial','Blocked'].map(x=><MenuItem key={x} value={x}>{x}</MenuItem>)}
                </TextField>
                <TextField fullWidth multiline label="Thoughts, distractions or next step" value={reflection} onChange={e=>setReflection(e.target.value.slice(0,1900))}/>
                <Box sx={{ pt: 1, width: '100%' }}>
                  <Typography variant="caption" color="text.secondary">
                    Got distracted? Tap what pulled you away — it’s just a note, the timer keeps going.
                  </Typography>
                  <Stack direction="row" spacing={0.75} justifyContent="center" flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                    {DISTRACTIONS.map((d) => (
                      <Chip
                        key={d.kind}
                        size="small"
                        variant="outlined"
                        label={`${d.emoji} ${d.label}`}
                        onClick={() =>
                          logDistraction({ kind: d.kind, sessionId: session.id })
                            .unwrap()
                            .then((r) => toast(`Logged: ${d.label}. Back to it 💪`, 'info', { label: 'Undo', onClick: () => void deleteDistraction(r.id) }))
                            .catch((e) => toast(errorMessage(e), 'error'))
                        }
                      />
                    ))}
                  </Stack>
                  {(todayDistractions.data?.total ?? 0) > 0 && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                      Today: {todayDistractions.data!.byKind.map((x) => `${distractionLabel(x.kind)} ×${x.count}`).join(' · ')}
                    </Typography>
                  )}
                </Box>
              </Stack>
            ) : (
              <Stack spacing={2} sx={{ maxWidth: 440, mx: 'auto', textAlign: 'left' }}>
                <ToggleButtonGroup exclusive fullWidth value={mode} onChange={(_, v) => v && setMode(v)} size="small" aria-label="Timer mode">
                  <ToggleButton value="POMODORO">Pomodoro · {prefs?.pomodoroFocusMinutes ?? 25}m</ToggleButton>
                  <ToggleButton value="FOCUS">Open focus</ToggleButton>
                </ToggleButtonGroup>
                <TextField label="What will you work on?" value={label} onChange={(e) => setLabel(e.target.value)} />
                <TopicPicker value={topicId} onChange={setTopicId} label="Link a learning topic (counts toward progress)" />
                <TextField select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {['STUDY', 'PRACTICE', 'CAREER', 'PROJECT', 'PERSONAL', 'HEALTH'].map((x) => (
                    <MenuItem key={x} value={x}>
                      {x.toLowerCase()}
                    </MenuItem>
                  ))}
                </TextField>
                <Button size="large" variant="contained" startIcon={<PlayArrowRounded />} onClick={() => void doStart()} disabled={s.isLoading}>
                  {breakUntil ? 'Skip break & start' : 'Start'}
                </Button>
              </Stack>
            )}
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={2}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <StatCard label="Today" value={minutesLabel(todayMin)} hint={dailyTarget ? `${Math.round((todayMin / dailyTarget) * 100)}% of target` : undefined} progress={dailyTarget ? (todayMin / dailyTarget) * 100 : undefined} />
              <StatCard label="Pomodoros" value={pomodoros} hint={`${minutesLabel(weekMin)} this week`} color="success" />
            </Box>
            <SectionCard title="Recent sessions" subtitle="Last 7 days">
              <QueryState q={week} empty={<EmptyState compact icon={<SelfImprovementRounded />} title="No sessions yet" description="Start a Pomodoro — every minute counts toward your analytics." />}>
                {(list) => (
                  <List dense disablePadding sx={{ maxHeight: 420, overflow: 'auto' }}>
                    {list
                      .filter((x) => x.status === 'FINISHED')
                      .map((x) => (
                        <ListItem
                          key={x.id}
                          divider
                          secondaryAction={
                            <Tooltip title="Delete session">
                              <IconButton
                                size="small"
                                aria-label="Delete session"
                                onClick={async () => (await confirm({ title: 'Delete this session?', description: 'Its minutes will be removed from your stats.', danger: true, confirmLabel: 'Delete' })) && remove(x.id)}
                              >
                                <DeleteOutlineRounded fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          }
                        >
                          <ListItemText
                            primary={`${minutesLabel(Math.round(x.activeSeconds / 60))} · ${x.label ?? x.topic?.title ?? x.kind.toLowerCase()}`}
                            secondary={`${fmtDateTime(x.startedAt)} · ${x.category.toLowerCase()}${x.kind === 'MANUAL' ? ' · manual' : ''}`}
                          />
                        </ListItem>
                      ))}
                  </List>
                )}
              </QueryState>
            </SectionCard>
            {dailyTarget > 0 && (
              <Card sx={{ p: 2 }}>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Daily study budget
                </Typography>
                <LinearProgress variant="determinate" value={Math.min(100, (todayMin / dailyTarget) * 100)} color={todayMin >= dailyTarget ? 'success' : 'primary'} aria-label="Daily study budget" />
                <Typography variant="caption" color="text.secondary">
                  {todayMin >= dailyTarget ? 'Target reached — protect your rest.' : `${minutesLabel(dailyTarget - todayMin)} to go`}
                </Typography>
              </Card>
            )}
          </Stack>
        </Grid>
      </Grid>
    </Box>
  );
}
