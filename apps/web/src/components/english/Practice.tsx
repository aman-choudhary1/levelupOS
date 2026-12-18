import { useMemo, useState, type ReactNode } from 'react';
import { alpha, Alert, Box, Button, Card, Chip, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, LinearProgress, MenuItem, Rating, Stack, Switch, TextField, Tooltip, Typography, useTheme } from '@mui/material';
import MicRounded from '@mui/icons-material/MicRounded';
import StopRounded from '@mui/icons-material/StopRounded';
import ShuffleRounded from '@mui/icons-material/ShuffleRounded';
import KeyboardRounded from '@mui/icons-material/KeyboardRounded';
import DownloadRounded from '@mui/icons-material/DownloadRounded';
import AutoAwesomeRounded from '@mui/icons-material/AutoAwesomeRounded';
import VisibilityRounded from '@mui/icons-material/VisibilityRounded';
import { ENGLISH_CATEGORY_LABEL, FILLERS, FRAMEWORK_HINT, IDEAL_WPM, analyzeSpeech, practiceScore, speechTips, type EnglishCategory, type SelfRating } from '@levelup/shared';
import { useEnglishFeedbackMutation, useEnglishQuestionsQuery, useSaveSpeakingAttemptMutation } from '../../api/endpoints';
import type { EnglishQuestion } from '../../api/types';
import { errorMessage } from '../../api/base';
import { Markdown } from '../Markdown';
import { useToast } from '../ui';
import { speechSupport, useLiveTranscriptPref, useSpeechPractice, type Take } from './useSpeechPractice';

export type PromptQ = Pick<EnglishQuestion, 'id' | 'question' | 'category' | 'framework' | 'tips'> & { answer?: string | null };
export const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const catLabel = (c: string) => ENGLISH_CATEGORY_LABEL[c as EnglishCategory] ?? c;

/** Transcript with fillers highlighted. */
export function MarkedTranscript({ text }: { text: string }) {
  const theme = useTheme();
  const parts = useMemo(() => {
    const re = new RegExp(`(?<![A-Za-z'])(${[...FILLERS].sort((a, b) => b.length - a.length).map((f) => f.replace(/ /g, '\\s+')).join('|')})(?![A-Za-z'])`, 'gi');
    return text.split(re);
  }, [text]);
  if (!text) return <Typography color="text.secondary">No transcript.</Typography>;
  return (
    <Typography sx={{ lineHeight: 1.8 }}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Box key={i} component="mark" sx={{ bgcolor: alpha(theme.palette.warning.main, 0.25), color: 'warning.main', borderRadius: 0.5, px: 0.25, fontWeight: 700 }}>
            {p}
          </Box>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </Typography>
  );
}

function Metric({ label, value, hint, good }: { label: string; value: ReactNode; hint?: string; good?: boolean | null }) {
  return (
    <Tooltip title={hint ?? ''}>
      <Box sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: 'action.hover', minWidth: 92 }}>
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
        <Typography sx={{ fontWeight: 800, fontSize: 20, color: good === true ? 'success.main' : good === false ? 'warning.main' : 'text.primary' }}>{value}</Typography>
      </Box>
    </Tooltip>
  );
}

const RATING_LABELS: [keyof SelfRating, string, string][] = [
  ['fluency', 'Fluency', 'Did it flow without long stops?'],
  ['clarity', 'Clarity', 'Would a stranger understand every point?'],
  ['confidence', 'Confidence', 'Steady voice, no apologising, clear ending?'],
  ['structure', 'Structure', 'Did you follow the framework (STAR / PREP)?'],
];

/** After a take: metrics, tips, transcript, self-rating, save, optional AI feedback. */
export function TakeResult({ take, question, mode = 'practice', mockId, onSaved, onRetry, compact }: { take: Take; question: PromptQ | null; mode?: 'practice' | 'mock' | 'free'; mockId?: string; onSaved?: (score: number) => void; onRetry?: () => void; compact?: boolean }) {
  const [transcript, setTranscript] = useState(take.transcript);
  const [duration, setDuration] = useState(take.durationSeconds);
  const [rating, setRating] = useState<SelfRating>({ fluency: 3, clarity: 3, confidence: 3, structure: 3 });
  const [notes, setNotes] = useState('');
  const [saved, setSaved] = useState(false);
  const [edit, setEdit] = useState(!take.transcript);
  const [save, s] = useSaveSpeakingAttemptMutation();
  const toast = useToast();
  const m = useMemo(() => analyzeSpeech(transcript, duration), [transcript, duration]);
  const hasText = m.words >= 10;
  const score = practiceScore(hasText ? m : null, rating);
  const tips = hasText ? speechTips(m) : [];

  const doSave = () =>
    save({ questionId: question?.id ?? null, mode, mockId: mockId ?? null, durationSeconds: duration, transcript, rating, notes: notes || null })
      .unwrap()
      .then((a) => {
        setSaved(true);
        toast(`Saved · score ${a.score}`);
        onSaved?.(a.score);
      })
      .catch((e) => toast(errorMessage(e), 'error'));

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <Box sx={{ textAlign: 'center', minWidth: 110 }}>
          <Typography sx={{ fontSize: 44, fontWeight: 900, lineHeight: 1, color: score.score >= 75 ? 'success.main' : score.score >= 50 ? 'warning.main' : 'error.main' }} data-testid="take-score">
            {score.score}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            practice score
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flex: 1 }}>
          <Metric label="Time" value={fmtClock(duration)} />
          {hasText && (
            <>
              <Metric label="Words / min" value={m.wpm} good={m.wpm >= IDEAL_WPM.min && m.wpm <= IDEAL_WPM.max} hint={`Comfortable interview pace is ${IDEAL_WPM.min}–${IDEAL_WPM.max}`} />
              <Metric label="Fillers" value={m.fillerCount} good={m.fillersPerMinute < 3} hint={`${m.fillersPerMinute} per minute`} />
              <Metric label="Unsure phrases" value={m.hedgeCount} good={m.hedgeCount < 2} hint="maybe, I guess, just, sorry…" />
              <Metric label="Words" value={m.words} />
            </>
          )}
        </Stack>
      </Stack>
      {score.parts.length > 0 && !compact && (
        <Stack direction="row" spacing={2} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
          {score.parts.map((p) => (
            <Box key={p.label} sx={{ minWidth: 120, flex: 1 }}>
              <Typography variant="caption" color="text.secondary">
                {p.label} {p.points}/{p.max}
              </Typography>
              <LinearProgress variant="determinate" value={(p.points / p.max) * 100} sx={{ height: 6, borderRadius: 3 }} />
            </Box>
          ))}
        </Stack>
      )}
      {tips.length > 0 && (
        <Alert severity="info" icon={false} sx={{ mb: 2 }}>
          <Stack component="ul" sx={{ m: 0, pl: 2 }} spacing={0.5}>
            {tips.map((t) => (
              <li key={t}>
                <Typography variant="body2">{t}</Typography>
              </li>
            ))}
          </Stack>
        </Alert>
      )}
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
        <Typography variant="subtitle2">What you said</Typography>
        <Button size="small" onClick={() => setEdit(!edit)}>
          {edit ? 'Done editing' : 'Fix transcript'}
        </Button>
      </Stack>
      {edit ? (
        <Stack spacing={1}>
          <TextField multiline minRows={4} value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder="Type (or correct) what you said — fillers like “um” count too." slotProps={{ htmlInput: { 'aria-label': 'Transcript' } }} />
          <TextField type="number" size="small" label="Seconds spoken" value={duration} onChange={(e) => setDuration(Math.max(1, Number(e.target.value) || 1))} sx={{ maxWidth: 160 }} />
        </Stack>
      ) : (
        <Box sx={{ p: 1.5, borderRadius: 2, border: 1, borderColor: 'divider' }}>
          <MarkedTranscript text={transcript} />
        </Box>
      )}
      {take.audioUrl && (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.5 }}>
          <audio controls src={take.audioUrl} style={{ height: 36, maxWidth: '100%' }} aria-label="Your recording" />
          <Button size="small" startIcon={<DownloadRounded />} href={take.audioUrl} download={`answer-${new Date().toISOString().slice(0, 16).replace(':', '')}.webm`}>
            Save audio
          </Button>
        </Stack>
      )}
      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
        Rate yourself honestly — listen to the recording first
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}>
        {RATING_LABELS.map(([k, label, hint]) => (
          <Stack key={k} direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 1.5, py: 0.75, borderRadius: 2, bgcolor: 'action.hover' }}>
            <Tooltip title={hint}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {label}
              </Typography>
            </Tooltip>
            <Rating value={rating[k]} onChange={(_, v) => v && setRating({ ...rating, [k]: v })} aria-label={label} />
          </Stack>
        ))}
      </Box>
      {!compact && <TextField sx={{ mt: 1.5 }} size="small" label="Note to self (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. start with my project, not my college" />}
      <Stack direction="row" spacing={1} sx={{ mt: 2 }} flexWrap="wrap" useFlexGap>
        <Button variant="contained" disabled={saved || s.isLoading} onClick={() => void doSave()}>
          {saved ? 'Saved ✓' : 'Save attempt'}
        </Button>
        {onRetry && (
          <Button variant="outlined" onClick={onRetry}>
            Try again
          </Button>
        )}
        {!compact && <AiFeedbackButton question={question?.question ?? ''} transcript={transcript} />}
      </Stack>
    </Box>
  );
}

function AiFeedbackButton({ question, transcript }: { question: string; transcript: string }) {
  const [open, setOpen] = useState(false);
  const [run, r] = useEnglishFeedbackMutation();
  const [preview, setPreview] = useState<{ user?: string; configured?: boolean } | null>(null);
  const [text, setText] = useState('');
  const toast = useToast();
  const openPreview = () =>
    run({ question, transcript })
      .unwrap()
      .then((p) => {
        setPreview(p);
        setText('');
        setOpen(true);
      })
      .catch((e) => toast(errorMessage(e), 'error'));
  return (
    <>
      <Button startIcon={<AutoAwesomeRounded />} disabled={transcript.trim().length < 20 || r.isLoading} onClick={() => void openPreview()}>
        AI feedback
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>AI feedback on your answer (optional)</DialogTitle>
        <DialogContent>
          {text ? (
            <Markdown>{text}</Markdown>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Only this text is sent to your configured AI provider — no audio, nothing else from the app:
              </Typography>
              <Box component="pre" sx={{ whiteSpace: 'pre-wrap', fontSize: 13, p: 1.5, bgcolor: 'action.hover', borderRadius: 2, maxHeight: 260, overflow: 'auto' }}>
                {preview?.user}
              </Box>
              {!preview?.configured && (
                <Alert severity="info" sx={{ mt: 1 }}>
                  AI is not set up. Add AI_PROVIDER, AI_API_KEY and AI_MODEL to .env to use this. Everything else here works without AI.
                </Alert>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Close</Button>
          {!text && (
            <Button
              variant="contained"
              disabled={!preview?.configured || r.isLoading}
              onClick={() =>
                run({ question, transcript, confirmed: true })
                  .unwrap()
                  .then((x) => setText(x.text ?? ''))
                  .catch((e) => toast(errorMessage(e), 'error'))
              }
            >
              Send & get feedback
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}

/** Big mic button with an elapsed ring towards the target time. */
export function MicButton({ recording, elapsed, target, onStart, onStop, disabled }: { recording: boolean; elapsed: number; target: number; onStart: () => void; onStop: () => void; disabled?: boolean }) {
  const theme = useTheme();
  const size = 132;
  const r = 60;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, elapsed / target);
  const over = elapsed > target * 1.5;
  return (
    <Box sx={{ position: 'relative', width: size, height: size, mx: 'auto' }}>
      <svg width={size} height={size} style={{ position: 'absolute', inset: 0 }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={alpha(theme.palette.text.primary, 0.08)} strokeWidth={6} />
        {recording && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={over ? theme.palette.warning.main : theme.palette.success.main} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <Box
        component="button"
        disabled={disabled}
        onClick={recording ? onStop : onStart}
        aria-label={recording ? 'Stop recording' : 'Start speaking'}
        sx={{
          position: 'absolute',
          inset: 14,
          borderRadius: '50%',
          border: 0,
          cursor: 'pointer',
          display: 'grid',
          placeItems: 'center',
          color: '#fff',
          bgcolor: recording ? 'error.main' : 'primary.main',
          boxShadow: recording ? `0 0 0 8px ${alpha(theme.palette.error.main, 0.18)}` : 'none',
          transition: 'box-shadow .3s, background-color .2s',
          '@keyframes pulse': { '0%,100%': { boxShadow: `0 0 0 6px ${alpha(theme.palette.error.main, 0.2)}` }, '50%': { boxShadow: `0 0 0 14px ${alpha(theme.palette.error.main, 0.06)}` } },
          animation: recording ? 'pulse 1.6s ease-in-out infinite' : 'none',
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          '&:disabled': { opacity: 0.5, cursor: 'not-allowed' },
          '&:focus-visible': { outline: 3, outlineColor: 'primary.light', outlineOffset: 3 },
        }}
      >
        {recording ? <StopRounded sx={{ fontSize: 44 }} /> : <MicRounded sx={{ fontSize: 44 }} />}
      </Box>
    </Box>
  );
}

/** Recorder + live transcript + result. Used by Practice; Mock drives its own flow with the same hook. */
export function Recorder({ question, target = 90 }: { question: PromptQ | null; target?: number }) {
  const [live, setLive] = useLiveTranscriptPref();
  const sp = useSpeechPractice({ liveTranscript: live });
  const support = speechSupport();
  const [typing, setTyping] = useState(false);
  const [nonce, setNonce] = useState(0);

  if (sp.take || typing)
    return (
      <TakeResult
        key={nonce}
        take={sp.take ?? { durationSeconds: 60, transcript: '', audioUrl: null }}
        question={question}
        onRetry={() => {
          sp.reset();
          setTyping(false);
          setNonce((n) => n + 1);
        }}
      />
    );
  return (
    <Box sx={{ textAlign: 'center' }}>
      <MicButton recording={sp.recording} elapsed={sp.elapsed} target={target} onStart={() => void sp.start()} onStop={() => void sp.stop()} disabled={!support.record} />
      <Typography sx={{ mt: 1, fontWeight: 800, fontSize: 28, fontVariantNumeric: 'tabular-nums' }}>{fmtClock(sp.elapsed)}</Typography>
      <Typography variant="body2" color="text.secondary">
        {sp.recording ? (sp.elapsed < target ? `Aim for about ${fmtClock(target)} — tap to stop` : 'Good length — wrap up with one clear closing line') : 'Tap the mic and answer out loud, like in the real interview'}
      </Typography>
      {sp.error && (
        <Alert severity="warning" sx={{ mt: 2, textAlign: 'left' }}>
          {sp.error}
        </Alert>
      )}
      {sp.recording && live && support.transcript && (
        <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, border: 1, borderColor: 'divider', textAlign: 'left', minHeight: 72 }} aria-live="polite">
          <Typography>
            {sp.transcript}{' '}
            <Typography component="span" color="text.secondary">
              {sp.interim}
            </Typography>
          </Typography>
        </Box>
      )}
      {!sp.recording && (
        <Stack spacing={1} alignItems="center" sx={{ mt: 2 }}>
          {support.transcript ? (
            <FormControlLabel
              control={<Switch size="small" checked={live} onChange={(e) => setLive(e.target.checked)} />}
              label={<Typography variant="caption">Live transcript (Chrome sends the audio to its speech service; turn off to keep audio only on this device)</Typography>}
            />
          ) : (
            <Typography variant="caption" color="text.secondary">
              Live transcript needs Chrome or Edge. You can still record, listen back and type the key sentences.
            </Typography>
          )}
          <Button size="small" startIcon={<KeyboardRounded />} onClick={() => setTyping(true)}>
            Type instead
          </Button>
        </Stack>
      )}
    </Box>
  );
}

/** Practice tab: today's prompt (or any question), framework, tips, recorder. */
export function PracticeTab({ initial, fromBank = false }: { initial: PromptQ | null; fromBank?: boolean }) {
  const [category, setCategory] = useState('');
  const qs = useEnglishQuestionsQuery(category ? { category } : undefined);
  // Lock the question when the tab opens; saving an attempt changes "today's question" on the server, but not this screen.
  const [picked, setPicked] = useState<PromptQ | null>(initial);
  const [showAnswer, setShowAnswer] = useState(false);
  const [key, setKey] = useState(0);
  const list = qs.data ?? [];
  const current = picked ?? list[0] ?? null;
  const full = list.find((q) => q.id === current?.id);
  const shuffle = () => {
    const pool = list.filter((q) => q.id !== current?.id);
    if (!pool.length) return;
    // Prefer questions you have practised least.
    const min = Math.min(...pool.map((q) => q._count?.attempts ?? 0));
    const least = pool.filter((q) => (q._count?.attempts ?? 0) === min);
    setPicked(least[Math.floor(Math.random() * least.length)]!);
    setShowAnswer(false);
    setKey((k) => k + 1);
  };
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1.15fr' } }}>
      <Card sx={{ p: 2.5 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }} flexWrap="wrap" useFlexGap>
          <TextField select size="small" label="Category" value={category} onChange={(e) => (setCategory(e.target.value), setPicked(null), setKey((k) => k + 1))} sx={{ minWidth: 180 }}>
            <MenuItem value="">Any</MenuItem>
            {Object.entries(ENGLISH_CATEGORY_LABEL).map(([k, v]) => (
              <MenuItem key={k} value={k}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          <Button size="small" startIcon={<ShuffleRounded />} onClick={shuffle}>
            Another question
          </Button>
        </Stack>
        {current ? (
          <>
            <Typography variant="overline" color="primary">
              {!fromBank && picked?.id === initial?.id ? `Today's question · ${catLabel(current.category)}` : catLabel(current.category)}
            </Typography>
            <Typography variant="h3" sx={{ fontWeight: 800, my: 1, lineHeight: 1.3 }} data-testid="practice-question">
              {current.question}
            </Typography>
            <Chip size="small" color="primary" variant="outlined" label={`${current.framework}: ${FRAMEWORK_HINT[current.framework]}`} sx={{ mb: 1.5, maxWidth: '100%' }} />
            {current.tips && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                💡 {current.tips}
              </Typography>
            )}
            {full?.answer && (
              <>
                <Button size="small" startIcon={<VisibilityRounded />} onClick={() => setShowAnswer(!showAnswer)}>
                  {showAnswer ? 'Hide my prepared answer' : 'Peek at my prepared answer'}
                </Button>
                <Collapse in={showAnswer}>
                  <Box sx={{ mt: 1, p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
                    <Markdown>{full.answer}</Markdown>
                  </Box>
                </Collapse>
              </>
            )}
            <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, border: 1, borderColor: 'divider', borderStyle: 'dashed' }}>
              <Typography variant="caption" color="text.secondary">
                Before you start: sit straight, one slow breath, smile. Speak a little slower than feels natural. A 1-second pause is better than “umm”.
              </Typography>
            </Box>
          </>
        ) : (
          <Typography color="text.secondary">No questions yet.</Typography>
        )}
      </Card>
      <Card sx={{ p: 2.5 }}>
        <Recorder key={`${current?.id}-${key}`} question={current} target={current?.category === 'intro' ? 75 : 90} />
      </Card>
    </Box>
  );
}
