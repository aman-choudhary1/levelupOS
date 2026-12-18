import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, Grid, LinearProgress, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import CancelRounded from '@mui/icons-material/CancelRounded';
import RemoveCircleOutlineRounded from '@mui/icons-material/RemoveCircleOutlineRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import { useAttemptResultsQuery, useCreateTestMutation, useStartAttemptMutation } from '../api/endpoints';
import type { ResultGroup } from '../api/types';
import { errorMessage } from '../api/base';
import { ErrorState, LoadingCards, PageHeader, SectionCard, StatCard, useToast } from '../components/ui';
import { clock, fmtDateTime } from '../lib/format';

function GroupTable({ rows, label }: { rows: ResultGroup[]; label: string }) {
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{label}</TableCell>
            <TableCell align="right">Correct</TableCell>
            <TableCell align="right">Wrong</TableCell>
            <TableCell align="right">Skipped</TableCell>
            <TableCell align="right">Net</TableCell>
            <TableCell sx={{ minWidth: 120 }}>Accuracy</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.name}>
              <TableCell>{r.name === 'TECHNICAL' ? 'Technical' : r.name === 'GENERAL' ? 'General' : r.name}</TableCell>
              <TableCell align="right">{r.correct}</TableCell>
              <TableCell align="right">{r.wrong}</TableCell>
              <TableCell align="right">{r.skipped}</TableCell>
              <TableCell align="right" sx={{ fontWeight: 700 }}>
                {r.net}
              </TableCell>
              <TableCell>
                {r.accuracy === null ? (
                  '—'
                ) : (
                  <Stack direction="row" spacing={1} alignItems="center">
                    <LinearProgress variant="determinate" value={r.accuracy} sx={{ flex: 1, height: 6 }} color={r.accuracy < 60 ? 'error' : r.accuracy < 80 ? 'warning' : 'success'} aria-label={`${r.name} accuracy`} />
                    <Typography variant="caption">{r.accuracy}%</Typography>
                  </Stack>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

export default function TestResultsPage() {
  const { id = '' } = useParams();
  const theme = useTheme();
  const q = useAttemptResultsQuery(id);
  const [filter, setFilter] = useState<'ALL' | 'WRONG' | 'SKIPPED' | 'CORRECT'>('WRONG');
  const [createTest] = useCreateTestMutation();
  const [start] = useStartAttemptMutation();
  const navigate = useNavigate();
  const toast = useToast();
  const r = q.data;
  const weak = useMemo(() => r?.byTopic.filter((t) => t.accuracy !== null && t.accuracy < 60) ?? [], [r]);
  if (q.isLoading) return <LoadingCards count={4} />;
  if (q.isError || !r) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const pct = r.maxScore ? (r.score / r.maxScore) * 100 : 0;
  const shown = r.questions.filter((x) => filter === 'ALL' || x.outcome === filter);

  const practiceWeak = async () => {
    try {
      const t = await createTest({ type: 'CUSTOM', count: 15, durationMinutes: 20, includeDrafts: true, prioritiseWeak: true, title: 'Mistake-focused practice' }).unwrap();
      const a = await start(t.id).unwrap();
      navigate(`/exam/attempt/${a.id}`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <Box>
      <PageHeader
        eyebrow="Results"
        title={r.test.title}
        subtitle={`Submitted ${fmtDateTime(r.submittedAt)}${r.durationSeconds ? ` · time taken ${clock(r.durationSeconds)}` : ''}`}
        actions={
          <>
            <Button variant="outlined" onClick={() => navigate('/exam?tab=mocks')}>
              Back to tests
            </Button>
            <Button variant="contained" startIcon={<ReplayRounded />} onClick={() => void practiceWeak()}>
              Practise my mistakes
            </Button>
          </>
        }
      />
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, mb: 2 }}>
        <StatCard label="Net score" value={`${r.score} / ${r.maxScore}`} hint={`${Math.round(pct * 10) / 10}%`} progress={Math.max(0, pct)} color={pct >= 85 ? 'success' : pct >= 40 ? 'primary' : 'error'} />
        <StatCard label="Correct" value={r.correct} hint={`+${r.correct}`} color="success" />
        <StatCard label="Wrong" value={r.wrong} hint={`−${r.wrong * 0.25} (negative marking)`} color="error" />
        <StatCard label="Skipped" value={r.skipped} hint="0 marks" color="warning" />
      </Box>
      {r.test.type === 'FULL_MOCK' && (
        <Alert severity={pct >= 40 ? 'success' : 'warning'} sx={{ mb: 2 }}>
          {pct >= 40 ? 'Above the 40% UR/OBC qualifying threshold from the notice.' : 'Below the 40% UR/OBC qualifying threshold — focus on accuracy before attempting more questions.'} Your personal target is 85+.
        </Alert>
      )}
      {r.test.type === 'FULL_MOCK' && r.durationSeconds !== null && (
        <SectionCard title="Mock pacing">
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Typography variant="body2">{clock(Math.min(r.durationSeconds, 7200))} of 120:00 used</Typography>
            <Typography variant="body2">{clock(Math.max(0, 7200 - r.durationSeconds))} remaining at submission</Typography>
            <Typography variant="body2">{r.correct + r.wrong} of {r.questions.length} answered</Typography>
            {r.correct + r.wrong > 0 && <Typography variant="body2">
              {Math.round(Math.min(r.durationSeconds, 7200) / (r.correct + r.wrong))} seconds elapsed per answered question
            </Typography>}
          </Stack>
        </SectionCard>
      )}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 12, md: 6 }}>
          <SectionCard title="By section">
            <GroupTable rows={r.bySection} label="Section" />
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <SectionCard title="Weak topics in this attempt" subtitle="Accuracy below 60%">
            {weak.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No weak topics detected in this attempt.
              </Typography>
            ) : (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {weak.map((w) => (
                  <Chip key={w.name} color="error" variant="outlined" label={`${w.name} · ${w.accuracy}%`} />
                ))}
              </Stack>
            )}
          </SectionCard>
        </Grid>
        <Grid size={12}>
          <SectionCard title="By subject">
            <GroupTable rows={r.bySubject} label="Subject" />
          </SectionCard>
        </Grid>
      </Grid>
      <SectionCard
        title="Answer review"
        action={
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)}>
            <ToggleButton value="WRONG">Wrong ({r.wrong})</ToggleButton>
            <ToggleButton value="SKIPPED">Skipped ({r.skipped})</ToggleButton>
            <ToggleButton value="CORRECT">Correct ({r.correct})</ToggleButton>
            <ToggleButton value="ALL">All</ToggleButton>
          </ToggleButtonGroup>
        }
      >
        <Stack spacing={1.5}>
          {shown.length === 0 && (
            <Typography color="text.secondary" variant="body2">
              Nothing in this filter.
            </Typography>
          )}
          {shown.map((x) => (
            <Paper key={x.key} sx={{ p: 2, borderLeft: 4, borderLeftColor: x.outcome === 'CORRECT' ? 'success.main' : x.outcome === 'WRONG' ? 'error.main' : 'warning.main' }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }} flexWrap="wrap" useFlexGap>
                {x.outcome === 'CORRECT' ? <CheckCircleRounded color="success" /> : x.outcome === 'WRONG' ? <CancelRounded color="error" /> : <RemoveCircleOutlineRounded color="warning" />}
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  {x.key.toUpperCase()}
                </Typography>
                {x.subjectTitle && <Chip size="small" label={x.subjectTitle} variant="outlined" />}
                {x.topicTitle && <Chip size="small" label={x.topicTitle} variant="outlined" />}
              </Stack>
              <Typography sx={{ fontWeight: 600, whiteSpace: 'pre-wrap', mb: 1 }}>{x.stem}</Typography>
              <Stack spacing={0.5}>
                {x.options.map((o) => {
                  const correct = o.key === x.correctKey;
                  const mine = o.key === x.selectedOptionKey;
                  return (
                    <Box key={o.key} sx={{ px: 1.25, py: 0.75, borderRadius: 1.5, bgcolor: correct ? alpha(theme.palette.success.main, 0.14) : mine ? alpha(theme.palette.error.main, 0.14) : 'transparent' }}>
                      <Typography variant="body2">
                        <strong>{o.key}.</strong> {o.text} {correct && '✓ correct'} {mine && !correct && '✗ your answer'}
                      </Typography>
                    </Box>
                  );
                })}
              </Stack>
              {x.explanation && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  <strong>Explanation:</strong> {x.explanation}
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary">
                Source: {x.sourceLabel}
              </Typography>
            </Paper>
          ))}
        </Stack>
      </SectionCard>
    </Box>
  );
}
