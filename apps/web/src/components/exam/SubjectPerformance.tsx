import { Box, Chip, LinearProgress, Stack, Table, TableBody, TableCell, TableHead, TableRow, Tooltip, Typography } from '@mui/material';
import { useSubjectPerformanceQuery } from '../../api/endpoints';
import { EmptyState, ErrorState, LoadingList, SectionCard } from '../ui';

/** Per-subject results across every submitted test (diagnostic, cumulative, topic, mock). */
export function SubjectPerformanceCard() {
  const q = useSubjectPerformanceQuery();
  return (
    <SectionCard title="Subject-wise performance" subtitle="All submitted tests · net marks use +1 / −0.25 per attempted question">
      {q.isLoading ? (
        <LoadingList rows={5} />
      ) : q.isError || !q.data ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : q.data.every((s) => s.answered === 0) ? (
        <EmptyState compact title="No test answers yet" description="Take the diagnostic or a checkpoint test — subject accuracy and mastery appear here." />
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Subject</TableCell>
                <TableCell align="right">Answered</TableCell>
                <TableCell sx={{ minWidth: 130 }}>Accuracy</TableCell>
                <TableCell align="right">
                  <Tooltip title="Average marks per attempted question with exam marking. 1.00 = perfect; below 0.4 means guessing costs you.">
                    <span>Net / Q</span>
                  </Tooltip>
                </TableCell>
                <TableCell sx={{ minWidth: 110 }}>Mastered topics</TableCell>
                <TableCell>Recent tests</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {q.data.map((s) => (
                <TableRow key={s.subjectId}>
                  <TableCell>
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {s.title}
                      </Typography>
                      {s.section === 'GENERAL' && <Chip size="small" label="general" sx={{ height: 18, fontSize: 10 }} />}
                    </Stack>
                  </TableCell>
                  <TableCell align="right">{s.answered}</TableCell>
                  <TableCell>
                    {s.accuracy === null ? (
                      '—'
                    ) : (
                      <Stack direction="row" spacing={1} alignItems="center">
                        <LinearProgress variant="determinate" value={s.accuracy} sx={{ flex: 1, height: 6 }} color={s.accuracy < 60 ? 'error' : s.accuracy < 80 ? 'warning' : 'success'} aria-label={`${s.title} accuracy`} />
                        <Typography variant="caption">{s.accuracy}%</Typography>
                      </Stack>
                    )}
                  </TableCell>
                  <TableCell align="right" sx={{ color: s.netPerQuestion !== null && s.netPerQuestion < 0.4 ? 'error.main' : undefined, fontWeight: 600 }}>
                    {s.netPerQuestion ?? '—'}
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption">
                      {s.mastery.MASTERED ?? 0}/{s.topics} ({s.masteredPercent}%)
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5}>
                      {s.trend.map((t) => (
                        <Tooltip key={t.attemptId} title={`${t.type.toLowerCase().replace('_', ' ')} · ${t.accuracy ?? '—'}%`}>
                          <Box sx={{ width: 8, height: 22, borderRadius: 0.5, bgcolor: 'action.hover', display: 'flex', alignItems: 'flex-end' }}>
                            <Box sx={{ width: '100%', height: `${t.accuracy ?? 0}%`, borderRadius: 0.5, bgcolor: (t.accuracy ?? 0) < 60 ? 'error.main' : (t.accuracy ?? 0) < 80 ? 'warning.main' : 'success.main' }} />
                          </Box>
                        </Tooltip>
                      ))}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
    </SectionCard>
  );
}
