import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  AppBar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  IconButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  Toolbar,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import FlagRounded from '@mui/icons-material/FlagRounded';
import OutlinedFlagRounded from '@mui/icons-material/OutlinedFlagRounded';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import GridViewRounded from '@mui/icons-material/GridViewRounded';
import TimerRounded from '@mui/icons-material/TimerRounded';
import { useAttemptQuery, useSaveAnswerMutation, useSubmitAttemptMutation } from '../api/endpoints';
import { apiError, errorMessage } from '../api/base';
import { ErrorState, LoadingCards, useToast } from '../components/ui';
import { clock } from '../lib/format';

type Ans = Record<string, { selectedOptionKey: string | null; flagged: boolean }>;

export default function TestAttemptPage() {
  const { id = '' } = useParams();
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const navigate = useNavigate();
  const toast = useToast();
  const q = useAttemptQuery(id, { refetchOnFocus: false });
  const [save] = useSaveAnswerMutation();
  const [submit, s] = useSubmitAttemptMutation();
  const [answers, setAnswers] = useState<Ans>({});
  const [visited, setVisited] = useState<Set<string>>(new Set());
  const [idx, setIdx] = useState(0);
  const [section, setSection] = useState<'ALL' | 'TECHNICAL' | 'GENERAL'>('ALL');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState(0);
  const offset = useRef(0);
  const submitted = useRef(false);

  const a = q.data;
  useEffect(() => {
    if (!a) return;
    setAnswers(a.answers);
    offset.current = new Date(a.serverNow).getTime() - Date.now();
    if (a.status === 'SUBMITTED') navigate(`/exam/results/${a.id}`, { replace: true });
  }, [a, navigate]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const questions = useMemo(() => a?.questions ?? [], [a]);
  const list = useMemo(() => questions.map((x, i) => ({ ...x, i })).filter((x) => section === 'ALL' || x.section === section), [questions, section]);
  const current = questions[idx];
  useEffect(() => {
    if (current) setVisited((v) => (v.has(current.key) ? v : new Set(v).add(current.key)));
  }, [current]);

  const remaining = a ? Math.floor((new Date(a.deadlineAt).getTime() - (now + offset.current)) / 1000) : 0;

  const finish = useCallback(
    async (auto = false) => {
      if (submitted.current) return;
      submitted.current = true;
      try {
        await submit(id).unwrap();
        if (auto) toast("Time's up — your attempt was submitted automatically", 'info');
        navigate(`/exam/results/${id}`, { replace: true });
      } catch (e) {
        submitted.current = false;
        toast(errorMessage(e), 'error');
      }
    },
    [id, navigate, submit, toast],
  );

  useEffect(() => {
    if (a && a.status === 'IN_PROGRESS' && remaining <= 0) void finish(true);
  }, [remaining, a, finish]);

  // Warn before leaving mid-attempt (answers are saved, but the clock keeps running).
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (!submitted.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, []);

  const choose = useCallback(
    async (key: string, option: string | null, flagged?: boolean) => {
      const prev = answers[key];
      const next = { selectedOptionKey: option, flagged: flagged ?? prev?.flagged ?? false };
      setAnswers((x) => ({ ...x, [key]: next }));
      setSaving((n) => n + 1);
      try {
        await save({ id, key, selectedOptionKey: option, flagged: next.flagged }).unwrap();
      } catch (e) {
        const err = apiError(e);
        if (err?.code === 'DEADLINE_PASSED' || err?.code === 'ATTEMPT_CLOSED') {
          submitted.current = true;
          toast(err.message, 'info');
          navigate(`/exam/results/${id}`, { replace: true });
        } else {
          setAnswers((x) => ({ ...x, [key]: prev ?? { selectedOptionKey: null, flagged: false } }));
          toast(`Answer not saved: ${errorMessage(e)}`, 'error');
        }
      } finally {
        setSaving((n) => n - 1);
      }
    },
    [answers, id, navigate, save, toast],
  );

  // Keyboard: A–F / 1–6 choose, ←/→ navigate, F flag.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current || confirmOpen || (e.target as HTMLElement).tagName === 'INPUT') return;
      const k = e.key.toUpperCase();
      const byLetter = current.options.find((o) => o.key === k);
      const byNum = /^[1-6]$/.test(k) ? current.options[Number(k) - 1] : undefined;
      if (byLetter || byNum) void choose(current.key, (byLetter ?? byNum)!.key);
      else if (e.key === 'ArrowRight') setIdx((i) => Math.min(questions.length - 1, i + 1));
      else if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1));
      else if (k === 'F' && !e.ctrlKey) void choose(current.key, answers[current.key]?.selectedOptionKey ?? null, !answers[current.key]?.flagged);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, choose, questions.length, answers, confirmOpen]);

  if (q.isLoading) return <Box sx={{ p: 3 }}><LoadingCards count={2} height={240} /></Box>;
  if (q.isError || !a) return <Box sx={{ p: 3 }}><ErrorState error={q.error} onRetry={q.refetch} /></Box>;

  const answered = questions.filter((x) => answers[x.key]?.selectedOptionKey).length;
  const flagged = questions.filter((x) => answers[x.key]?.flagged).length;
  const statusOf = (key: string) => (answers[key]?.flagged ? 'flagged' : answers[key]?.selectedOptionKey ? 'answered' : visited.has(key) ? 'seen' : 'new');
  const colors = { answered: theme.palette.success.main, flagged: theme.palette.warning.main, seen: theme.palette.error.main, new: theme.palette.text.disabled };
  const lowTime = remaining < 300;

  const palette = (
    <Box sx={{ p: 2, width: desktop ? 300 : '100%' }}>
      <Tabs value={section} onChange={(_, v) => setSection(v)} variant="fullWidth" sx={{ mb: 1.5 }}>
        <Tab value="ALL" label="All" />
        <Tab value="TECHNICAL" label="Technical" />
        <Tab value="GENERAL" label="General" />
      </Tabs>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 0.75 }}>
        {list.map((x) => {
          const st = statusOf(x.key);
          return (
            <Button
              key={x.key}
              size="small"
              onClick={() => (setIdx(x.i), setPaletteOpen(false))}
              aria-label={`Question ${x.i + 1}, ${st}`}
              sx={{
                minWidth: 0,
                p: 0.5,
                fontWeight: 700,
                borderRadius: 1.5,
                border: 2,
                borderColor: x.i === idx ? 'primary.main' : 'transparent',
                bgcolor: alpha(colors[st], st === 'new' ? 0.12 : 0.22),
                color: 'text.primary',
              }}
            >
              {x.i + 1}
            </Button>
          );
        })}
      </Box>
      <Stack spacing={0.5} sx={{ mt: 2 }}>
        {(
          [
            ['answered', `Answered (${answered})`],
            ['flagged', `Marked for review (${flagged})`],
            ['seen', 'Visited, not answered'],
            ['new', 'Not visited'],
          ] as const
        ).map(([k, l]) => (
          <Stack key={k} direction="row" spacing={1} alignItems="center">
            <Box sx={{ width: 14, height: 14, borderRadius: 0.75, bgcolor: alpha(colors[k], 0.5) }} />
            <Typography variant="caption">{l}</Typography>
          </Stack>
        ))}
      </Stack>
      <Button fullWidth variant="contained" color="success" sx={{ mt: 2 }} onClick={() => setConfirmOpen(true)}>
        Submit test
      </Button>
    </Box>
  );

  return (
    <Box sx={{ minHeight: '100dvh', bgcolor: 'background.default' }}>
      <AppBar position="sticky" color="default" sx={{ bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar sx={{ gap: 1.5 }}>
          <Typography sx={{ fontWeight: 700, flex: 1, minWidth: 0 }} noWrap>
            {a.test.title}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>
            {saving > 0 ? 'Saving…' : 'All answers saved'}
          </Typography>
          <Chip
            icon={<TimerRounded />}
            color={lowTime ? 'error' : 'primary'}
            label={clock(Math.max(0, remaining))}
            sx={{ fontWeight: 800, fontSize: 16, fontVariantNumeric: 'tabular-nums', px: 1 }}
            role="timer"
            aria-label={`Time remaining ${clock(Math.max(0, remaining))}`}
          />
          {!desktop && (
            <IconButton aria-label="Question palette" onClick={() => setPaletteOpen(true)}>
              <GridViewRounded />
            </IconButton>
          )}
        </Toolbar>
      </AppBar>
      <Box sx={{ display: 'flex', maxWidth: 1300, mx: 'auto' }}>
        <Box sx={{ flex: 1, p: { xs: 2, md: 3 }, minWidth: 0 }}>
          {lowTime && remaining > 0 && <Alert severity="warning" sx={{ mb: 2 }}>Less than 5 minutes left. Unanswered questions score 0; wrong answers score −0.25.</Alert>}
          {current && (
            <Paper sx={{ p: { xs: 2, md: 3 } }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
                <Chip label={`Q ${idx + 1} / ${questions.length}`} color="primary" />
                <Chip label={current.section === 'TECHNICAL' ? 'Technical' : 'General'} variant="outlined" />
                {current.subjectTitle && <Chip size="small" label={current.subjectTitle} variant="outlined" />}
                <Box sx={{ flex: 1 }} />
                <Button
                  size="small"
                  color="warning"
                  startIcon={answers[current.key]?.flagged ? <FlagRounded /> : <OutlinedFlagRounded />}
                  onClick={() => void choose(current.key, answers[current.key]?.selectedOptionKey ?? null, !answers[current.key]?.flagged)}
                >
                  {answers[current.key]?.flagged ? 'Marked' : 'Mark for review'}
                </Button>
              </Stack>
              <Typography sx={{ fontSize: 18, fontWeight: 600, whiteSpace: 'pre-wrap', mb: 2.5 }} id="question-stem">
                {current.stem}
              </Typography>
              <Stack spacing={1.25} role="radiogroup" aria-labelledby="question-stem">
                {current.options.map((o) => {
                  const sel = answers[current.key]?.selectedOptionKey === o.key;
                  return (
                    <Paper
                      key={o.key}
                      role="radio"
                      aria-checked={sel}
                      tabIndex={0}
                      onClick={() => void choose(current.key, o.key)}
                      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), void choose(current.key, o.key))}
                      sx={{
                        p: 1.75,
                        display: 'flex',
                        gap: 1.5,
                        alignItems: 'center',
                        cursor: 'pointer',
                        borderColor: sel ? 'primary.main' : 'divider',
                        borderWidth: sel ? 2 : 1,
                        bgcolor: sel ? alpha(theme.palette.primary.main, 0.1) : 'transparent',
                        '&:hover': { borderColor: 'primary.main' },
                      }}
                    >
                      <Box sx={{ width: 32, height: 32, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, flexShrink: 0, bgcolor: sel ? 'primary.main' : 'action.hover', color: sel ? '#fff' : 'text.primary' }}>{o.key}</Box>
                      <Typography sx={{ whiteSpace: 'pre-wrap' }}>{o.text}</Typography>
                    </Paper>
                  );
                })}
              </Stack>
              <Stack direction="row" spacing={1} sx={{ mt: 3 }} flexWrap="wrap" useFlexGap>
                <Button startIcon={<ChevronLeftRounded />} disabled={idx === 0} onClick={() => setIdx(idx - 1)}>
                  Previous
                </Button>
                <Button color="inherit" disabled={!answers[current.key]?.selectedOptionKey} onClick={() => void choose(current.key, null)}>
                  Clear response
                </Button>
                <Box sx={{ flex: 1 }} />
                {idx < questions.length - 1 ? (
                  <Button variant="contained" endIcon={<ChevronRightRounded />} onClick={() => setIdx(idx + 1)}>
                    Save & next
                  </Button>
                ) : (
                  <Button variant="contained" color="success" onClick={() => setConfirmOpen(true)}>
                    Finish
                  </Button>
                )}
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
                Keys: A–D or 1–4 to answer · ←/→ to move · F to mark for review. Source: {current.sourceLabel}
              </Typography>
            </Paper>
          )}
        </Box>
        {desktop && <Box sx={{ borderLeft: 1, borderColor: 'divider', position: 'sticky', top: 64, alignSelf: 'flex-start', maxHeight: 'calc(100dvh - 64px)', overflowY: 'auto' }}>{palette}</Box>}
      </Box>
      {!desktop && (
        <Drawer anchor="bottom" open={paletteOpen} onClose={() => setPaletteOpen(false)}>
          {palette}
        </Drawer>
      )}
      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <DialogTitle>Submit your test?</DialogTitle>
        <DialogContent>
          <Typography>
            Answered <strong>{answered}</strong> of {questions.length} · marked for review <strong>{flagged}</strong> · unanswered <strong>{questions.length - answered}</strong>.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            After submission answers are locked. Scoring: +{a.scoring.correct} correct, {a.scoring.wrong} wrong, {a.scoring.unanswered} unanswered.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)}>Keep working</Button>
          <Button variant="contained" color="success" disabled={s.isLoading} onClick={() => void finish()}>
            Submit
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
