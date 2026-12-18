import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Chip, LinearProgress, Link, Stack, Tooltip, Typography } from '@mui/material';
import TaskAltRounded from '@mui/icons-material/TaskAltRounded';
import VisibilityRounded from '@mui/icons-material/VisibilityRounded';
import { PHRASE_INTERVALS } from '@levelup/shared';
import { useMistakeReviewQuery, useReviewMistakeMutation } from '../api/endpoints';
import type { Mistake } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, LoadingList, ErrorState, SectionCard, useToast } from './ui';
import { Markdown } from './Markdown';

const GRADES = [
  { v: 'again' as const, label: 'Again', key: '1', tip: 'Would make this mistake again — see it tomorrow', color: 'error' as const },
  { v: 'good' as const, label: 'Good', key: '2', tip: 'Got it right in my head — next interval', color: 'primary' as const },
  { v: 'easy' as const, label: 'Easy', key: '3', tip: 'Obvious now — skip an interval', color: 'success' as const },
];

function Card({ m, onGrade, busy }: { m: Mistake; onGrade: (g: 'again' | 'good' | 'easy') => void; busy: boolean }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!shown && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setShown(true);
      } else if (shown && !busy) {
        const g = GRADES.find((x) => x.key === e.key);
        if (g) onGrade(g.v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, busy, onGrade]);
  const link = m.dsaProblem ? `/dsa?open=${m.dsaProblem.id}` : m.topic ? `/exam?tab=syllabus&topic=${m.topic.id}` : null;
  return (
    <Box data-testid="mistake-card">
      <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mb: 1 }}>
        <Chip size="small" label={m.source.toLowerCase()} />
        {(m.topic || m.dsaProblem) && <Chip size="small" variant="outlined" label={m.topic?.title ?? m.dsaProblem?.title} {...(link ? { component: RouterLink, to: link, clickable: true } : {})} />}
        <Chip size="small" variant="outlined" label={m.reviewCount ? `reviewed ${m.reviewCount}×` : 'first review'} />
      </Stack>
      <Typography variant="h6" sx={{ mb: 1, whiteSpace: 'pre-wrap' }}>
        {m.title}
      </Typography>
      {m.yourAnswer && (
        <Typography variant="body2" color="error.main" sx={{ mb: 1 }}>
          Last time you answered: <b>{m.yourAnswer}</b>
        </Typography>
      )}
      {!shown ? (
        <Box sx={{ py: 3 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Think: what is the right answer, and why did you get it wrong? Then reveal.
          </Typography>
          <Button variant="contained" startIcon={<VisibilityRounded />} onClick={() => setShown(true)}>
            Reveal answer <Typography component="span" variant="caption" sx={{ ml: 1, opacity: 0.7 }}>(Space)</Typography>
          </Button>
        </Box>
      ) : (
        <Box>
          <Alert severity="success" icon={false} sx={{ mb: 1.5 }}>
            <Typography variant="body2">
              Correct answer: <b>{m.correctAnswer ?? '—'}</b>
            </Typography>
          </Alert>
          {m.explanation && (
            <Box sx={{ mb: 1.5, '& p': { my: 0.5 } }}>
              <Markdown>{m.explanation}</Markdown>
            </Box>
          )}
          {m.note && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              My note: {m.note}
            </Typography>
          )}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {GRADES.map((g) => (
              <Tooltip key={g.v} title={`${g.tip} (key ${g.key})`}>
                <span>
                  <Button disabled={busy} color={g.color} variant={g.v === 'good' ? 'contained' : 'outlined'} onClick={() => onGrade(g.v)}>
                    {g.label}
                  </Button>
                </span>
              </Tooltip>
            ))}
          </Stack>
        </Box>
      )}
      {link && (
        <Link component={RouterLink} to={link} variant="caption" sx={{ display: 'inline-block', mt: 2 }}>
          Open the {m.dsaProblem ? 'problem' : 'topic'}
        </Link>
      )}
    </Box>
  );
}

/** Flash-card review of past mistakes on a 1·3·7·15·30-day ladder; passing the last step marks it fixed. */
export function MistakeReview() {
  const [scope, setScope] = useState<'due' | 'all'>('due');
  const q = useMistakeReviewQuery({ scope });
  const [review, r] = useReviewMistakeMutation();
  const toast = useToast();
  const [done, setDone] = useState<string[]>([]);
  const queue = useMemo(() => (q.data?.items ?? []).filter((m) => !done.includes(m.id)), [q.data, done]);
  const current = queue[0];
  const total = done.length + queue.length;
  const grade = (g: 'again' | 'good' | 'easy') => {
    if (!current || r.isLoading) return;
    const id = current.id;
    review({ id, grade: g })
      .unwrap()
      .then((res) => {
        setDone((d) => [...d, id]);
        if (res.resolvedAt) toast('Fixed for good — moved out of your review queue 🎉');
      })
      .catch((e) => toast(errorMessage(e), 'error'));
  };
  return (
    <SectionCard
      title="Mistake review"
      subtitle={`Every wrong answer from tests and DSA comes back after ${PHRASE_INTERVALS.join(', ')} days until you stop repeating it.`}
      action={
        <Button size="small" onClick={() => { setDone([]); setScope(scope === 'due' ? 'all' : 'due'); }}>
          {scope === 'due' ? 'Practise all open mistakes' : 'Only due today'}
        </Button>
      }
    >
      {q.isError ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : q.isLoading ? (
        <LoadingList rows={3} />
      ) : !current ? (
        <EmptyState
          icon={<TaskAltRounded />}
          title={done.length ? `Done — ${done.length} mistake${done.length > 1 ? 's' : ''} reviewed` : 'No mistakes due'}
          description="Wrong answers in CSPDCL tests and mistakes you log on DSA problems appear here on the right day."
        />
      ) : (
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 2 }}>
            <LinearProgress variant="determinate" value={total ? (done.length / total) * 100 : 0} sx={{ flex: 1, height: 6, borderRadius: 3 }} />
            <Typography variant="caption" color="text.secondary">
              {done.length + 1} / {total}
            </Typography>
          </Stack>
          <Card key={current.id} m={current} onGrade={grade} busy={r.isLoading} />
        </Box>
      )}
    </SectionCard>
  );
}
