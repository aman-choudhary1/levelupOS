import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Chip, CircularProgress, LinearProgress, List, ListItemButton, ListItemText, Stack, Tooltip, Typography } from '@mui/material';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import RocketLaunchRounded from '@mui/icons-material/RocketLaunchRounded';
import { useReadinessQuery } from '../api/endpoints';
import type { ScorePart } from '../api/types';
import { EmptyState, ErrorState, LoadingCards, PageHeader, SectionCard, StatCard } from '../components/ui';
import { fmtDate, fmtDateTime } from '../lib/format';

const tone = (v: number | null) => (v === null ? 'inherit' : v >= 70 ? 'success' : v >= 40 ? 'warning' : 'error');

function ScoreRing({ value, label }: { value: number | null; label: string }) {
  return (
    <Stack alignItems="center" spacing={0.5} sx={{ minWidth: 120 }}>
      <Box sx={{ position: 'relative', display: 'inline-flex' }}>
        <CircularProgress variant="determinate" value={100} size={112} thickness={5} sx={{ color: 'action.hover', position: 'absolute' }} />
        <CircularProgress variant="determinate" value={value ?? 0} size={112} thickness={5} color={tone(value)} aria-label={`${label} ${value ?? 'no data'}`} />
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          <Typography variant="h4" fontWeight={800} data-testid={`score-${label.toLowerCase().replace(/\s+/g, '-')}`}>
            {value ?? '—'}
          </Typography>
        </Box>
      </Box>
      <Typography variant="caption" color="text.secondary">
        {label} / 100
      </Typography>
    </Stack>
  );
}

function Parts({ parts }: { parts: ScorePart[] }) {
  return (
    <Stack spacing={1.25} sx={{ flex: 1, minWidth: 220 }}>
      {parts.map((p) => (
        <Box key={p.key}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline">
            <Typography variant="body2" fontWeight={600}>
              {p.label} <Typography component="span" variant="caption" color="text.secondary">· weight {p.weight}%</Typography>
            </Typography>
            <Typography variant="body2" fontWeight={700}>
              {p.value ?? '—'}
            </Typography>
          </Stack>
          <LinearProgress variant="determinate" value={p.value ?? 0} color={tone(p.value) === 'inherit' ? 'primary' : (tone(p.value) as 'success')} sx={{ height: 6, borderRadius: 3, my: 0.4, opacity: p.value === null ? 0.35 : 1 }} />
          <Typography variant="caption" color="text.secondary">
            {p.detail}
          </Typography>
        </Box>
      ))}
    </Stack>
  );
}

export default function ReadinessPage() {
  const q = useReadinessQuery(undefined, { pollingInterval: 5 * 60_000 });
  const navigate = useNavigate();
  const d = q.data;
  return (
    <Box>
      <PageHeader
        eyebrow="Mission control"
        title="Am I ready?"
        subtitle="One place that tells you how ready you are for the CSPDCL exam and for job interviews, and exactly what to do next. Every score is computed from your own data — open each part to see why."
      />
      {q.isError ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : !d ? (
        <LoadingCards count={4} />
      ) : (
        <Stack spacing={2}>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' } }}>
            <StatCard label="Days to exam" value={d.exam.daysToExam ?? '—'} hint={d.exam.examDate ? fmtDate(d.exam.examDate) : 'set the exam date in the CSPDCL planner'} color={d.exam.daysToExam !== null && d.exam.daysToExam <= 14 ? 'error' : 'primary'} onClick={() => navigate('/exam?tab=plan')} />
            <StatCard label="Plan days behind" value={d.exam.behindDays} hint={d.exam.behindDays ? 'reschedule from the plan' : 'on track'} color={d.exam.behindDays ? 'warning' : 'success'} onClick={() => navigate('/exam?tab=plan')} />
            <StatCard label="Revisions due" value={d.counts.overdueRevisions} color={d.counts.overdueRevisions ? 'warning' : 'success'} onClick={() => navigate('/revisions')} />
            <StatCard label="Mistakes to review" value={d.counts.mistakesDue} color={d.counts.mistakesDue ? 'warning' : 'success'} onClick={() => navigate('/revisions?tab=mistakes')} />
          </Box>

          <SectionCard title="Do this next" subtitle="Ranked by urgency: interviews, falling behind, due reviews, then today's plan and practice.">
            {d.actions.length === 0 ? (
              <EmptyState compact icon={<RocketLaunchRounded />} title="Nothing urgent" description="You are on top of everything. Pick a topic from the plan or solve the next DSA problem." />
            ) : (
              <List disablePadding data-testid="next-actions">
                {d.actions.map((a, i) => (
                  <ListItemButton key={a.key} component={RouterLink} to={a.href} divider sx={{ borderRadius: 1.5, gap: 1.5 }}>
                    <Typography variant="h6" color={i === 0 ? 'primary.main' : 'text.secondary'} sx={{ width: 24, textAlign: 'center' }}>
                      {i + 1}
                    </Typography>
                    <ListItemText primary={a.title} secondary={a.why} slotProps={{ primary: { fontWeight: i === 0 ? 700 : 600 } }} />
                    <Chip size="small" label={`~${a.minutes} min`} variant="outlined" />
                    <ArrowForwardRounded fontSize="small" color="action" />
                  </ListItemButton>
                ))}
              </List>
            )}
          </SectionCard>

          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
            <SectionCard title="CSPDCL exam readiness" action={<Button size="small" component={RouterLink} to="/exam">Open exam</Button>}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3} alignItems={{ xs: 'center', sm: 'flex-start' }}>
                <ScoreRing value={d.exam.score} label="Exam ready" />
                <Parts parts={d.exam.parts} />
              </Stack>
              <Box sx={{ mt: 2 }}>
                {d.exam.estimate ? (
                  <Alert severity="info" icon={false}>
                    <Typography variant="body2">
                      <b>Rough marks estimate: {d.exam.estimate.low}–{d.exam.estimate.high}</b> / 100 (most likely ~{d.exam.estimate.mid})
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Based on {d.exam.estimate.basis}, +1 / −0.25 marking. This is your own practice trend — not an official prediction or cut-off.
                    </Typography>
                  </Alert>
                ) : (
                  <Typography variant="caption" color="text.secondary">
                    A marks estimate appears after 40+ answered questions ({d.exam.answered} so far).
                  </Typography>
                )}
              </Box>
              {d.exam.subjects.length > 0 && (
                <Box sx={{ mt: 2 }}>
                  <Typography variant="subtitle2" gutterBottom>
                    Weakest subjects
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" gap={1}>
                    {d.exam.subjects.map((s) => (
                      <Tooltip key={s.id} title={`${s.answered} answered · ${s.masteredPercent}% topics mastered`}>
                        <Chip size="small" variant="outlined" color={s.accuracy !== null && s.accuracy < 60 ? 'error' : 'default'} label={`${s.title} · ${s.accuracy === null ? 'untested' : `${s.accuracy}%`}`} onClick={() => navigate('/exam?tab=tests')} />
                      </Tooltip>
                    ))}
                  </Stack>
                </Box>
              )}
            </SectionCard>

            <SectionCard title="Interview readiness" action={<Button size="small" component={RouterLink} to="/jobs">Open jobs</Button>}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3} alignItems={{ xs: 'center', sm: 'flex-start' }}>
                <ScoreRing value={d.interview.score} label="Interview ready" />
                <Parts parts={d.interview.parts} />
              </Stack>
              <Box sx={{ mt: 2 }}>
                <Typography variant="subtitle2" gutterBottom>
                  Upcoming interviews
                </Typography>
                {d.interview.upcoming.length === 0 ? (
                  <Typography variant="caption" color="text.secondary">
                    None scheduled. Add interview rounds to a job to get a prep countdown here.
                  </Typography>
                ) : (
                  <Stack spacing={0.5}>
                    {d.interview.upcoming.map((i) => (
                      <Typography key={i.id} variant="body2">
                        <b>{i.company}</b> · {i.role} — {i.name} {i.at ? `· ${fmtDateTime(i.at)}` : ''}
                      </Typography>
                    ))}
                  </Stack>
                )}
              </Box>
            </SectionCard>
          </Box>
        </Stack>
      )}
    </Box>
  );
}
