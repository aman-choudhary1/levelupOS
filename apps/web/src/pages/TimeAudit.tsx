import { useMemo, useState } from 'react';
import { Alert, Box, Chip, Grid, LinearProgress, Stack, Table, TableBody, TableCell, TableHead, TableRow, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import LightbulbRounded from '@mui/icons-material/LightbulbRounded';
import { addDays } from '@levelup/shared';
import { useMeQuery, useTimeAuditQuery } from '../api/endpoints';
import { EmptyState, ErrorState, LoadingCards, PageHeader, SectionCard, StatCard } from '../components/ui';
import { Chart } from '../components/Chart';
import { EnergyChart, distractionLabel } from '../components/productivity';
import { fmtDate, humanize, minutesLabel, todayIso } from '../lib/format';

export default function TimeAuditPage() {
  const theme = useTheme();
  const me = useMeQuery();
  const today = todayIso(me.data?.user.timezone);
  const [days, setDays] = useState(7);
  const q = useTimeAuditQuery({ from: addDays(today, -(days - 1)), to: today });
  const a = q.data;

  const dayOption = useMemo(
    () =>
      a && {
        tooltip: { trigger: 'axis', valueFormatter: (v: number) => minutesLabel(v) },
        legend: { data: ['Planned', 'Actually focused'], top: 0 },
        grid: { left: 8, right: 12, top: 36, bottom: 8, containLabel: true },
        xAxis: { type: 'category', data: a.days.map((d) => fmtDate(d.date, true)) },
        yAxis: { type: 'value', axisLabel: { formatter: (v: number) => `${Math.round(v / 60)}h` } },
        series: [
          { name: 'Planned', type: 'bar', barGap: '10%', barMaxWidth: 18, data: a.days.map((d) => d.plannedMinutes), itemStyle: { color: theme.palette.mode === 'dark' ? 'rgba(148,163,184,0.45)' : 'rgba(71,85,105,0.35)', borderRadius: [4, 4, 0, 0] } },
          { name: 'Actually focused', type: 'bar', barMaxWidth: 18, data: a.days.map((d) => d.actualMinutes), itemStyle: { color: theme.palette.primary.main, borderRadius: [4, 4, 0, 0] } },
        ],
      },
    [a, theme],
  );
  const hourOption = useMemo(
    () =>
      a && {
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => `${h}`), axisLabel: { interval: 2 } },
        yAxis: { type: 'value', minInterval: 1 },
        series: [{ type: 'bar', barMaxWidth: 12, data: a.distractions.byHour, itemStyle: { color: theme.palette.warning.main, borderRadius: [3, 3, 0, 0] } }],
      },
    [a, theme],
  );

  return (
    <Box>
      <PageHeader
        eyebrow="Insights"
        title="Time audit"
        subtitle="Planned vs actually focused, where your estimates go wrong, and what steals your attention — all from real sessions and tasks."
        actions={
          <ToggleButtonGroup exclusive size="small" value={days} onChange={(_, v) => v && setDays(v)} aria-label="Range">
            <ToggleButton value={7}>7 days</ToggleButton>
            <ToggleButton value={14}>14 days</ToggleButton>
            <ToggleButton value={30}>30 days</ToggleButton>
          </ToggleButtonGroup>
        }
      />
      {q.isLoading ? (
        <LoadingCards count={4} />
      ) : q.isError || !a ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : (
        <Grid container spacing={2}>
          <Grid size={12}>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' } }}>
              <StatCard label="Plan → reality" value={a.totals.adherence === null ? '—' : `${a.totals.adherence}%`} hint="focused ÷ planned" progress={a.totals.adherence ?? undefined} color={a.totals.adherence !== null && a.totals.adherence >= 80 ? 'success' : 'warning'} />
              <StatCard label="Focused" value={minutesLabel(a.totals.actualMinutes)} hint={`planned ${minutesLabel(a.totals.plannedMinutes)}`} />
              <StatCard label="Days planned" value={`${a.totals.plannedDays}/${a.days.length}`} hint={`${a.totals.shutdownDays} closed with shutdown`} color="info" />
              <StatCard label="Distractions" value={a.totals.distractions} hint={a.distractions.byKind[0] ? `top: ${distractionLabel(a.distractions.byKind[0].kind)}` : 'none logged'} color="error" />
            </Box>
          </Grid>
          {a.insights.length > 0 && (
            <Grid size={12}>
              <Stack spacing={1}>
                {a.insights.map((i, k) => (
                  <Alert key={k} icon={<LightbulbRounded />} severity={i.tone === 'positive' ? 'success' : i.tone === 'warning' ? 'warning' : 'info'}>
                    {i.text}
                  </Alert>
                ))}
              </Stack>
            </Grid>
          )}
          <Grid size={{ xs: 12, lg: 8 }}>
            <SectionCard title="Planned vs actually focused">
              {a.totals.plannedMinutes + a.totals.actualMinutes === 0 ? (
                <EmptyState compact title="No data yet" description="Plan a day on the Today page and run focus sessions — this chart compares the two." />
              ) : (
                dayOption && <Chart option={dayOption} height={260} summary={`Planned ${a.totals.plannedMinutes} minutes, focused ${a.totals.actualMinutes} minutes`} />
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <SectionCard title="Your focus hours">
              <EnergyChart energy={a.energy} />
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="By category" subtitle="Task estimates vs focus-session time">
              {a.byCategory.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No tasks or sessions in this range.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {a.byCategory.map((c) => {
                    const max = Math.max(c.plannedMinutes, c.actualMinutes, 1);
                    return (
                      <Box key={c.category}>
                        <Stack direction="row" justifyContent="space-between">
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {humanize(c.category)}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {minutesLabel(c.actualMinutes)} done / {minutesLabel(c.plannedMinutes)} planned
                          </Typography>
                        </Stack>
                        <LinearProgress variant="determinate" value={(c.plannedMinutes / max) * 100} color="inherit" sx={{ height: 5, mt: 0.5, color: 'text.disabled' }} aria-label={`${c.category} planned`} />
                        <LinearProgress variant="determinate" value={(c.actualMinutes / max) * 100} sx={{ height: 5, mt: 0.5 }} aria-label={`${c.category} actual`} />
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Estimate accuracy" subtitle="Finished tasks you focused on with a timer">
              {a.estimateAccuracy.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Start focus from a task (Today → ▶) and add an estimate. After finishing, you’ll see whether you under- or over-estimate.
                </Typography>
              ) : (
                <>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Category</TableCell>
                        <TableCell align="right">Estimated</TableCell>
                        <TableCell align="right">Actual</TableCell>
                        <TableCell align="right">×</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {a.estimateAccuracy.map((e) => (
                        <TableRow key={e.category}>
                          <TableCell>{humanize(e.category)}</TableCell>
                          <TableCell align="right">{minutesLabel(e.estimated)}</TableCell>
                          <TableCell align="right">{minutesLabel(e.actual)}</TableCell>
                          <TableCell align="right">
                            <Chip size="small" label={`${e.ratio}×`} color={e.ratio && e.ratio > 1.2 ? 'warning' : e.ratio && e.ratio < 0.8 ? 'info' : 'success'} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {a.underestimated.length > 0 && (
                    <Box sx={{ mt: 2 }}>
                      <Typography variant="subtitle2">Took much longer than planned</Typography>
                      {a.underestimated.map((u) => (
                        <Typography key={u.id} variant="body2" color="text.secondary">
                          {u.title} — {minutesLabel(u.actual)} vs {minutesLabel(u.estimated)} ({u.ratio}×)
                        </Typography>
                      ))}
                    </Box>
                  )}
                </>
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="What steals your focus">
              {a.distractions.byKind.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No distractions logged. Tap “Got distracted?” on the Focus page whenever it happens — patterns show up here.
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {a.distractions.byKind.map((d) => (
                    <Stack key={d.kind} direction="row" alignItems="center" spacing={1.5}>
                      <Typography variant="body2" sx={{ width: 150 }}>
                        {distractionLabel(d.kind)}
                      </Typography>
                      <LinearProgress variant="determinate" value={(d.count / a.distractions.byKind[0].count) * 100} color="warning" sx={{ flex: 1 }} aria-label={`${d.kind} count`} />
                      <Typography variant="body2" sx={{ width: 28, textAlign: 'right' }}>
                        {d.count}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="When distractions happen">
              {a.totals.distractions === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Nothing logged yet.
                </Typography>
              ) : (
                hourOption && <Chart option={hourOption} height={200} summary="Distractions by hour of day" />
              )}
            </SectionCard>
          </Grid>
        </Grid>
      )}
    </Box>
  );
}
