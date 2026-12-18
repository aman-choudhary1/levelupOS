import { useMemo, useState } from 'react';
import { Box, Card, Collapse, IconButton, Stack, Typography, useTheme } from '@mui/material';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { useDeleteSpeakingAttemptMutation, useSpeakingAttemptsQuery } from '../../api/endpoints';
import type { EnglishOverview } from '../../api/types';
import { Chart } from '../Chart';
import { EmptyState, LoadingList, SectionCard, useConfirm } from '../ui';
import { fmtDateTime } from '../../lib/format';
import { MarkedTranscript, catLabel, fmtClock } from './Practice';

export function ProgressTab({ overview }: { overview: EnglishOverview }) {
  const theme = useTheme();
  const attempts = useSpeakingAttemptsQuery({ limit: 100 });
  const [remove] = useDeleteSpeakingAttemptMutation();
  const confirm = useConfirm();
  const [open, setOpen] = useState<string | null>(null);
  const r = overview.recent;
  const scoreOpt = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      legend: { data: ['Score', 'Confidence ×20'] },
      xAxis: { type: 'category', data: r.map((x) => `#${x.n}`) },
      yAxis: { type: 'value', min: 0, max: 100 },
      series: [
        { name: 'Score', type: 'line', smooth: true, data: r.map((x) => x.score), itemStyle: { color: theme.palette.primary.main }, areaStyle: { opacity: 0.12 } },
        { name: 'Confidence ×20', type: 'line', smooth: true, data: r.map((x) => (x.confidence ? x.confidence * 20 : null)), itemStyle: { color: theme.palette.success.main } },
      ],
    }),
    [r, theme],
  );
  const deliveryOpt = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      legend: { data: ['Words / min', 'Fillers / min'] },
      xAxis: { type: 'category', data: r.filter((x) => x.wpm).map((x) => `#${x.n}`) },
      yAxis: [
        { type: 'value', name: 'WPM' },
        { type: 'value', name: 'Fillers', splitLine: { show: false } },
      ],
      series: [
        { name: 'Words / min', type: 'line', data: r.filter((x) => x.wpm).map((x) => x.wpm), itemStyle: { color: theme.palette.info.main }, markArea: { silent: true, itemStyle: { color: 'rgba(20,184,166,0.08)' }, data: [[{ yAxis: 110 }, { yAxis: 160 }]] } },
        { name: 'Fillers / min', type: 'bar', yAxisIndex: 1, data: r.filter((x) => x.wpm).map((x) => x.fillersPerMinute), itemStyle: { color: theme.palette.warning.main, borderRadius: [4, 4, 0, 0] } },
      ],
    }),
    [r, theme],
  );
  const daysOpt = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: overview.last30.map((d) => d.date.slice(5)) },
      yAxis: { type: 'value', name: 'min', minInterval: 1 },
      series: [{ type: 'bar', data: overview.last30.map((d) => d.minutes), itemStyle: { color: theme.palette.primary.main, borderRadius: [4, 4, 0, 0] } }],
    }),
    [overview.last30, theme],
  );
  if (!overview.totals.attempts) return <EmptyState title="No practice yet" description="Answer your first question in Practice — your score, pace and fillers will be charted here so you can see yourself improve." />;
  return (
    <Box>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, mb: 2 }}>
        <SectionCard title="Score & confidence (last 20 answers)">
          <Chart option={scoreOpt} height={240} summary={`Practice scores: ${r.map((x) => x.score).join(', ')}`} />
        </SectionCard>
        <SectionCard title="Pace & fillers" subtitle="Shaded band = comfortable 110–160 words/min">
          <Chart option={deliveryOpt} height={240} summary={`Words per minute: ${r.map((x) => x.wpm).join(', ')}`} />
        </SectionCard>
        <SectionCard title="Speaking minutes, last 30 days">
          <Chart option={daysOpt} height={200} summary={`Minutes per day for the last 30 days, total ${overview.last30.reduce((s, d) => s + d.minutes, 0)}`} />
        </SectionCard>
        <SectionCard title="Readiness by category">
          <Stack spacing={1}>
            {overview.questions.byCategory.map((c) => (
              <Stack key={c.category} direction="row" spacing={1} alignItems="center">
                <Typography variant="body2" sx={{ width: 170 }}>
                  {catLabel(c.category)}
                </Typography>
                <Box sx={{ flex: 1, height: 10, borderRadius: 5, bgcolor: 'action.hover', overflow: 'hidden', display: 'flex' }}>
                  <Box sx={{ width: `${(c.ready / c.total) * 100}%`, bgcolor: 'success.main' }} />
                  <Box sx={{ width: `${(Math.max(0, c.practiced - c.ready) / c.total) * 100}%`, bgcolor: 'primary.main', opacity: 0.5 }} />
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ width: 90, textAlign: 'right' }}>
                  {c.ready} ready · {c.practiced} tried
                </Typography>
              </Stack>
            ))}
          </Stack>
        </SectionCard>
      </Box>
      <SectionCard title="History">
        {attempts.isLoading ? (
          <LoadingList />
        ) : (
          <Stack divider={<Box sx={{ borderTop: 1, borderColor: 'divider' }} />}>
            {(attempts.data ?? []).map((a) => (
              <Box key={a.id} sx={{ py: 1 }}>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Typography sx={{ fontWeight: 900, width: 44, textAlign: 'center', color: a.score >= 75 ? 'success.main' : a.score >= 50 ? 'warning.main' : 'text.secondary' }}>{a.score}</Typography>
                  <Box sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setOpen(open === a.id ? null : a.id)}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {a.question?.question ?? 'Free speaking'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {[fmtDateTime(a.createdAt), a.mode === 'mock' ? 'mock' : null, fmtClock(a.durationSeconds), a.wpm ? `${a.wpm} wpm` : null, a.wpm ? `${a.fillerCount} fillers` : null].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                  <IconButton size="small" aria-label="Show transcript" onClick={() => setOpen(open === a.id ? null : a.id)}>
                    <ExpandMoreRounded fontSize="small" sx={{ transform: open === a.id ? 'rotate(180deg)' : 'none' }} />
                  </IconButton>
                  <IconButton
                    size="small"
                    aria-label="Delete attempt"
                    onClick={async () => {
                      if (await confirm({ title: 'Delete this attempt?', confirmLabel: 'Delete' })) await remove({ id: a.id });
                    }}
                  >
                    <DeleteOutlineRounded fontSize="small" />
                  </IconButton>
                </Stack>
                <Collapse in={open === a.id} unmountOnExit>
                  <Card variant="outlined" sx={{ p: 1.5, mt: 1 }}>
                    <MarkedTranscript text={a.transcript} />
                    {a.notes && (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                        📝 {a.notes}
                      </Typography>
                    )}
                  </Card>
                </Collapse>
              </Box>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Box>
  );
}
