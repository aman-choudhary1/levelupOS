import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Card, Chip, LinearProgress, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import RecordVoiceOverRounded from '@mui/icons-material/RecordVoiceOverRounded';
import { ENGLISH_CATEGORY_LABEL, FRAMEWORK_HINT, analyzeSpeech, speechTips } from '@levelup/shared';
import { useLazyEnglishMockQuery, useSaveSpeakingAttemptMutation } from '../../api/endpoints';
import { errorMessage } from '../../api/base';
import { useToast } from '../ui';
import { MarkedTranscript, MicButton, catLabel, fmtClock, type PromptQ } from './Practice';
import { speechSupport, useLiveTranscriptPref, useSpeechPractice } from './useSpeechPractice';

type Phase = 'setup' | 'think' | 'answer' | 'between' | 'done';
interface Result {
  q: PromptQ;
  durationSeconds: number;
  transcript: string;
  audioUrl: string | null;
  score: number;
  wpm: number;
  fillers: number;
}

export function MockTab() {
  const [count, setCount] = useState(5);
  const [think, setThink] = useState(15);
  const [answer, setAnswer] = useState(90);
  const [focus, setFocus] = useState('');
  const [phase, setPhase] = useState<Phase>('setup');
  const [set, setSet] = useState<{ mockId: string; questions: PromptQ[] } | null>(null);
  const [idx, setIdx] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [load, l] = useLazyEnglishMockQuery();
  const [save] = useSaveSpeakingAttemptMutation();
  const [live] = useLiveTranscriptPref();
  const sp = useSpeechPractice({ liveTranscript: live });
  const toast = useToast();
  const stopping = useRef(false);
  const starting = useRef(false);
  const q = set?.questions[idx] ?? null;

  const begin = () =>
    load({ count, focus: focus || undefined, nonce: Date.now() })
      .unwrap()
      .then((s) => {
        setSet(s);
        setIdx(0);
        setResults([]);
        setCountdown(think);
        setPhase('think');
      })
      .catch((e) => toast(errorMessage(e), 'error'));

  const finishAnswer = async () => {
    if (stopping.current || !q || !set) return;
    stopping.current = true;
    const take = await sp.stop();
    const m = analyzeSpeech(take.transcript, take.durationSeconds);
    let score = 0;
    try {
      const a = await save({ questionId: q.id, mode: 'mock', mockId: set.mockId, durationSeconds: take.durationSeconds, transcript: take.transcript }).unwrap();
      score = a.score;
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
    setResults((r) => [...r, { q, durationSeconds: take.durationSeconds, transcript: take.transcript, audioUrl: take.audioUrl, score, wpm: m.words >= 10 ? m.wpm : 0, fillers: m.fillerCount }]);
    stopping.current = false;
    setPhase(idx + 1 >= set.questions.length ? 'done' : 'between');
  };

  // Countdowns: thinking time, then the answer clock (auto-stops at the limit).
  useEffect(() => {
    if (phase === 'think') {
      if (countdown <= 0) {
        if (starting.current) return;
        starting.current = true;
        void sp.start().then(() => {
          starting.current = false;
          setPhase('answer');
        });
        return;
      }
      const t = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
      return () => window.clearTimeout(t);
    }
    if (phase === 'answer' && sp.recording && sp.elapsed >= answer) void finishAnswer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, countdown, sp.elapsed, sp.recording]);

  const next = () => {
    setIdx((i) => i + 1);
    setCountdown(think);
    setPhase('think');
  };

  if (phase === 'setup')
    return (
      <Card sx={{ p: 3, maxWidth: 720 }}>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
          <RecordVoiceOverRounded color="primary" />
          <Typography variant="h3">Mock interview</Typography>
        </Stack>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Questions come one by one like a real interview: short thinking time, then the mic starts by itself and the answer clock runs. No peeking at prepared answers. You get a summary at the end.
        </Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
          <TextField select size="small" label="Questions" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[3, 5, 7, 10].map((n) => (
              <MenuItem key={n} value={n}>
                {n}
              </MenuItem>
            ))}
          </TextField>
          <TextField select size="small" label="Thinking time" value={think} onChange={(e) => setThink(Number(e.target.value))}>
            {[5, 15, 30].map((n) => (
              <MenuItem key={n} value={n}>
                {n} s
              </MenuItem>
            ))}
          </TextField>
          <TextField select size="small" label="Answer limit" value={answer} onChange={(e) => setAnswer(Number(e.target.value))}>
            {[60, 90, 120, 180].map((n) => (
              <MenuItem key={n} value={n}>
                {fmtClock(n)}
              </MenuItem>
            ))}
          </TextField>
          <TextField select size="small" label="Focus" value={focus} onChange={(e) => setFocus(e.target.value)} sx={{ minWidth: 180 }}>
            <MenuItem value="">Mixed (recommended)</MenuItem>
            {Object.entries(ENGLISH_CATEGORY_LABEL).map(([k, v]) => (
              <MenuItem key={k} value={k}>
                {v}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
        {!speechSupport().record && <Alert severity="warning" sx={{ mb: 2 }}>This browser cannot record audio. Use Chrome or Edge for mock interviews.</Alert>}
        <Button variant="contained" size="large" disabled={l.isFetching || !speechSupport().record} onClick={() => void begin()}>
          Start mock interview
        </Button>
      </Card>
    );

  if (phase === 'done' && set) {
    const all = results.map((r) => r.transcript).join(' ');
    const total = results.reduce((s, r) => s + r.durationSeconds, 0);
    const m = analyzeSpeech(all, total);
    const scored = results.filter((r) => r.wpm);
    const avg = scored.length ? Math.round(scored.reduce((s, r) => s + r.score, 0) / scored.length) : null;
    return (
      <Card sx={{ p: 3 }}>
        <Typography variant="h3" sx={{ mb: 0.5 }}>
          Mock complete 🎯
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
          <Chip color="primary" label={`Average score ${avg ?? '—'}`} data-testid="mock-average" />
          <Chip label={`${fmtClock(total)} speaking`} />
          {m.words >= 10 && <Chip label={`${m.wpm} words/min`} />}
          {m.words >= 10 && <Chip color={m.fillersPerMinute < 3 ? 'success' : 'warning'} variant="outlined" label={`${m.fillerCount} fillers`} />}
        </Stack>
        {m.words >= 10 && (
          <Alert severity="info" icon={false} sx={{ mb: 2 }}>
            {speechTips(m).join(' ')}
          </Alert>
        )}
        {!scored.length && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            No transcript was captured, so pace and fillers could not be measured. Use Chrome or Edge with “Live transcript” on (Practice tab), and listen to your recordings below.
          </Alert>
        )}
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Question</TableCell>
                <TableCell>Time</TableCell>
                <TableCell>WPM</TableCell>
                <TableCell>Fillers</TableCell>
                <TableCell>Score</TableCell>
                <TableCell>Listen</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {results.map((r, i) => (
                <TableRow key={i}>
                  <TableCell sx={{ minWidth: 220 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {r.q.question}
                    </Typography>
                    <Box sx={{ mt: 0.5, fontSize: 13, color: 'text.secondary' }}>
                      <MarkedTranscript text={r.transcript.slice(0, 400)} />
                    </Box>
                  </TableCell>
                  <TableCell>{fmtClock(r.durationSeconds)}</TableCell>
                  <TableCell>{r.wpm || '—'}</TableCell>
                  <TableCell>{r.wpm ? r.fillers : '—'}</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>{r.wpm ? r.score : '—'}</TableCell>
                  <TableCell>{r.audioUrl && <audio controls src={r.audioUrl} style={{ height: 32, width: 180 }} aria-label={`Answer ${i + 1}`} />}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Recordings stay in this tab — use the menu on a player to download one before you leave. Scores and transcripts are saved in Progress.
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
          <Button variant="contained" onClick={() => setPhase('setup')}>
            New mock
          </Button>
        </Stack>
      </Card>
    );
  }

  return (
    <Card sx={{ p: 3, maxWidth: 820, mx: 'auto', textAlign: 'center' }}>
      <LinearProgress variant="determinate" value={((idx + (phase === 'between' ? 1 : 0)) / (set?.questions.length ?? 1)) * 100} sx={{ mb: 2, height: 6, borderRadius: 3 }} />
      <Typography variant="overline" color="text.secondary">
        Question {idx + 1} of {set?.questions.length} · {q && catLabel(q.category)}
      </Typography>
      <Typography variant="h3" sx={{ fontWeight: 800, my: 1.5 }} data-testid="mock-question">
        {q?.question}
      </Typography>
      {q && <Chip size="small" variant="outlined" color="primary" label={`${q.framework}: ${FRAMEWORK_HINT[q.framework]}`} sx={{ mb: 2 }} />}
      {phase === 'think' && (
        <Box>
          <Typography sx={{ fontSize: 56, fontWeight: 900, color: 'primary.main' }}>{countdown}</Typography>
          <Typography color="text.secondary">Think: what is your first sentence and your example? The mic starts automatically.</Typography>
          <Button sx={{ mt: 1 }} onClick={() => setCountdown(0)}>
            I'm ready — start now
          </Button>
        </Box>
      )}
      {phase === 'answer' && (
        <Box>
          <MicButton recording={sp.recording} elapsed={sp.elapsed} target={answer} onStart={() => undefined} onStop={() => void finishAnswer()} />
          <Typography sx={{ mt: 1, fontWeight: 800, fontSize: 24, fontVariantNumeric: 'tabular-nums' }}>
            {fmtClock(sp.elapsed)} / {fmtClock(answer)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Tap the button when you finish your answer.
          </Typography>
          {sp.error && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              {sp.error}
            </Alert>
          )}
        </Box>
      )}
      {phase === 'between' && (
        <Box>
          <Typography color="success.main" sx={{ fontWeight: 700, mb: 1 }}>
            Answer saved. Breathe — next question.
          </Typography>
          <Button variant="contained" onClick={next}>
            Next question
          </Button>
        </Box>
      )}
    </Card>
  );
}
