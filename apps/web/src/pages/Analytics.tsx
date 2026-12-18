import { useMemo, useState } from 'react';
import { Alert, Box, Chip, Grid, LinearProgress, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import LightbulbRounded from '@mui/icons-material/LightbulbRounded';
import { addDays, startOfMonth, startOfWeek } from '@levelup/shared';
import { useAnalyticsQuery, useMeQuery } from '../api/endpoints';
import { EmptyState, ErrorState, LabeledProgress, LoadingCards, PageHeader, SectionCard, StatCard } from '../components/ui';
import { Chart } from '../components/Chart';
import { Heatmap } from '../components/Heatmap';
import { fmtDate, minutesLabel, todayIso } from '../lib/format';

interface A {
  range: { from: string; to: string; days: number };
  study: { days: { date: string; minutes: number }[]; byRoadmap: { title: string; minutes: number }[]; byCategory: { category: string; minutes: number }[]; totalMinutes: number; sessionCount: number; activeDays: number; weekday: { name: string; minutes: number }[]; averagePerDay: number };
  counts: { topicsCompleted: number; revisionsDone: number; problemsSolved: number; dsaAttempts: number; tasksCompleted: number; habitCheckIns: number; applications: number; questionsAnswered: number };
  completions: { topics: { date: string; count: number }[]; problems: { date: string; count: number }[] };
  dsa: { solvedByDifficulty: { difficulty: string; count: number }[] };
  exam: { attempts: { id: string; date: string; title: string; type: string; score: number; maxScore: number; percent: number; correct: number; wrong: number; skipped: number }[]; topicPerformance: { key: string; title: string; answered: number; accuracy: number | null; weak: boolean; correct: number; wrong: number }[] };
  roadmaps: { id: string; title: string; kind: string; progress: { percent: number; completed: number; total: number } }[];
  jobs: { funnel: { stage: string; count: number }[]; rejected: number; appliedInRange: { date: string; count: number }[] };
  habits: { scheduled: number; done: number; rate: number; perHabit: { id: string; title: string; rate: number; done: number; scheduled: number }[] };
  goals: Record<string, number>;
  productivity: { series: { date: string; score: number | null }[]; average: number | null } | null;
  insights: { tone: 'positive' | 'neutral' | 'warning'; text: string }[];
}

type Gran = 'day' | 'week' | 'month';
function bucket<T extends { date: string }>(rows: T[], gran: Gran, value: (r: T) => number) {
  if (gran === 'day') return rows.map((r) => ({ label: fmtDate(r.date, true), value: value(r) }));
  const m = new Map<string, number>();
  rows.forEach((r) => {
    const k = gran === 'week' ? startOfWeek(r.date) : startOfMonth(r.date);
    m.set(k, (m.get(k) ?? 0) + value(r));
  });
  return [...m.entries()].map(([k, v]) => ({ label: gran === 'week' ? `wk ${fmtDate(k, true)}` : new Date(`${k}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }), value: v }));
}

const PRESETS: [string, number][] = [
  ['7 days', 7],
  ['30 days', 30],
  ['90 days', 90],
  ['12 months', 365],
];

export default function AnalyticsPage() {
  const me = useMeQuery();
  const today = todayIso(me.data?.user.timezone);
  const [range, setRange] = useState({ from: addDays(today, -29), to: today });
  const [preset, setPreset] = useState<number | null>(30);
  const [gran, setGran] = useState<Gran>('day');
  const q = useAnalyticsQuery(range);
  const a = q.data as A | undefined;

  const studyOption = useMemo(() => {
    if (!a) return null;
    const b = bucket(a.study.days, gran, (r) => r.minutes);
    return {
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => minutesLabel(v) },
      xAxis: { type: 'category', data: b.map((x) => x.label) },
      yAxis: { type: 'value', axisLabel: { formatter: (v: number) => `${Math.round((v / 60) * 10) / 10}h` } },
      series: [{ type: 'bar', data: b.map((x) => x.value), barMaxWidth: 26, itemStyle: { borderRadius: [5, 5, 0, 0] } }],
    };
  }, [a, gran]);
  const pie = (rows: { name: string; value: number }[]) => ({
    tooltip: { trigger: 'item', valueFormatter: (v: number) => minutesLabel(v) },
    legend: { bottom: 0, type: 'scroll' },
    series: [{ type: 'pie', radius: ['45%', '72%'], center: ['50%', '45%'], itemStyle: { borderRadius: 6, borderWidth: 2, borderColor: 'transparent' }, label: { show: false }, data: rows }],
  });
  const examOption = useMemo(
    () =>
      a && {
        tooltip: { trigger: 'axis' },
        legend: { data: ['Score %'] },
        xAxis: { type: 'category', data: a.exam.attempts.map((x) => fmtDate(x.date, true)) },
        yAxis: { type: 'value', min: -25, max: 100 },
        series: [{ name: 'Score %', type: 'line', smooth: true, symbolSize: 8, data: a.exam.attempts.map((x) => x.percent) }],
      },
    [a],
  );
  const scoreOption = useMemo(
    () =>
      a?.productivity && {
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: a.productivity.series.map((s) => fmtDate(s.date, true)) },
        yAxis: { type: 'value', min: 0, max: 100 },
        series: [{ type: 'line', smooth: true, areaStyle: { opacity: 0.12 }, connectNulls: false, data: a.productivity.series.map((s) => s.score) }],
      },
    [a],
  );
  const completionOption = useMemo(() => {
    if (!a) return null;
    const t = bucket(a.completions.topics, gran, (r) => r.count);
    const p = bucket(a.completions.problems, gran, (r) => r.count);
    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['Topics completed', 'Problems solved'] },
      xAxis: { type: 'category', data: t.map((x) => x.label) },
      yAxis: { type: 'value', minInterval: 1 },
      series: [
        { name: 'Topics completed', type: 'bar', stack: 'c', data: t.map((x) => x.value) },
        { name: 'Problems solved', type: 'bar', stack: 'c', data: p.map((x) => x.value), itemStyle: { borderRadius: [5, 5, 0, 0] } },
      ],
    };
  }, [a, gran]);

  return (
    <Box>
      <PageHeader eyebrow="Insights" title="Analytics" subtitle="Every number here is computed from your stored records, in your timezone. No sample data." />
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }} alignItems={{ md: 'center' }}>
        <ToggleButtonGroup exclusive size="small" value={preset} onChange={(_, v) => v && (setPreset(v), setRange({ from: addDays(today, -(v - 1)), to: today }), setGran(v > 120 ? 'month' : v > 31 ? 'week' : 'day'))}>
          {PRESETS.map(([l, n]) => (
            <ToggleButton key={n} value={n}>
              {l}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <TextField type="date" label="From" value={range.from} onChange={(e) => (setPreset(null), setRange({ ...range, from: e.target.value }))} sx={{ maxWidth: 170 }} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField type="date" label="To" value={range.to} onChange={(e) => (setPreset(null), setRange({ ...range, to: e.target.value }))} sx={{ maxWidth: 170 }} slotProps={{ inputLabel: { shrink: true } }} />
        <Box sx={{ flex: 1 }} />
        <ToggleButtonGroup exclusive size="small" value={gran} onChange={(_, v) => v && setGran(v)} aria-label="Granularity">
          <ToggleButton value="day">Daily</ToggleButton>
          <ToggleButton value="week">Weekly</ToggleButton>
          <ToggleButton value="month">Monthly</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {q.isLoading ? (
        <LoadingCards count={8} />
      ) : q.isError || !a ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : (
        <Grid container spacing={2}>
          <Grid size={12}>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)', xl: 'repeat(8, 1fr)' } }}>
              <StatCard label="Study time" value={minutesLabel(a.study.totalMinutes)} hint={`${minutesLabel(a.study.averagePerDay)}/day avg`} />
              <StatCard label="Active days" value={`${a.study.activeDays}/${a.range.days}`} color="success" />
              <StatCard label="Topics done" value={a.counts.topicsCompleted} color="primary" />
              <StatCard label="Revisions" value={a.counts.revisionsDone} color="info" />
              <StatCard label="DSA solved" value={a.counts.problemsSolved} hint={`${a.counts.dsaAttempts} attempts`} color="warning" />
              <StatCard label="MCQs answered" value={a.counts.questionsAnswered} color="info" />
              <StatCard label="Tasks done" value={a.counts.tasksCompleted} color="success" />
              <StatCard label="Productivity" value={a.productivity?.average ?? '—'} hint="avg score" color="primary" />
            </Box>
          </Grid>
          {a.insights.length > 0 && (
            <Grid size={12}>
              <SectionCard title="Personalised insights">
                <Stack spacing={1}>
                  {a.insights.map((i, k) => (
                    <Alert key={k} icon={<LightbulbRounded />} severity={i.tone === 'positive' ? 'success' : i.tone === 'warning' ? 'warning' : 'info'}>
                      {i.text}
                    </Alert>
                  ))}
                </Stack>
              </SectionCard>
            </Grid>
          )}
          <Grid size={{ xs: 12, lg: 8 }}>
            <SectionCard title="Study time" subtitle={`${a.study.sessionCount} sessions`}>
              {a.study.totalMinutes === 0 ? <EmptyState compact title="No study sessions in this range" /> : studyOption && <Chart option={studyOption} height={260} summary={`Study time ${gran}: total ${minutesLabel(a.study.totalMinutes)}`} />}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <SectionCard title="Learning time distribution">
              {a.study.byRoadmap.length === 0 ? (
                <EmptyState compact title="No data" />
              ) : (
                <Chart option={pie(a.study.byRoadmap.map((r) => ({ name: r.title, value: r.minutes })))} height={260} summary={`Time by area: ${a.study.byRoadmap.map((r) => `${r.title} ${r.minutes} minutes`).join(', ')}`} />
              )}
            </SectionCard>
          </Grid>
          <Grid size={12}>
            <SectionCard title="Activity heatmap">
              <Heatmap days={a.study.days} target={me.data?.user.dailyMinutes || 60} />
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Completions" subtitle="Topics completed and DSA problems solved">
              {completionOption && <Chart option={completionOption} height={240} summary={`Completed ${a.counts.topicsCompleted} topics and solved ${a.counts.problemsSolved} problems`} />}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Weekday pattern">
              <Chart
                option={{ tooltip: { trigger: 'axis', valueFormatter: (v: number) => minutesLabel(v) }, xAxis: { type: 'category', data: a.study.weekday.map((w) => w.name) }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: a.study.weekday.map((w) => w.minutes), barMaxWidth: 30, itemStyle: { borderRadius: [5, 5, 0, 0], color: '#14B8A6' } }] }}
                height={240}
                summary={`Minutes by weekday: ${a.study.weekday.map((w) => `${w.name} ${w.minutes}`).join(', ')}`}
              />
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Subject completion">
              <Stack spacing={1.75}>
                {a.roadmaps.map((r) => (
                  <LabeledProgress key={r.id} label={`${r.title} · ${r.progress.completed}/${r.progress.total}`} value={r.progress.percent} />
                ))}
              </Stack>
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Exam performance" subtitle={`${a.exam.attempts.length} tests submitted in range`}>
              {a.exam.attempts.length === 0 ? <EmptyState compact title="No tests in this range" /> : examOption && <Chart option={examOption} height={220} summary={`Test scores: ${a.exam.attempts.map((x) => `${x.score}/${x.maxScore}`).join(', ')}`} />}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Topic accuracy (all-time tests)">
              {a.exam.topicPerformance.filter((t) => t.answered > 0).length === 0 ? (
                <EmptyState compact title="No answered questions yet" />
              ) : (
                <Box sx={{ overflowX: 'auto' }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Topic</TableCell>
                        <TableCell align="right">Answered</TableCell>
                        <TableCell>Accuracy</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {a.exam.topicPerformance
                        .filter((t) => t.answered > 0)
                        .slice(0, 12)
                        .map((t) => (
                          <TableRow key={t.key}>
                            <TableCell>
                              {t.title} {t.weak && <Chip size="small" color="error" label="weak" sx={{ height: 18, ml: 0.5 }} />}
                            </TableCell>
                            <TableCell align="right">{t.answered}</TableCell>
                            <TableCell sx={{ minWidth: 140 }}>
                              <Stack direction="row" spacing={1} alignItems="center">
                                <LinearProgress variant="determinate" value={t.accuracy ?? 0} sx={{ flex: 1, height: 6 }} color={(t.accuracy ?? 0) < 60 ? 'error' : (t.accuracy ?? 0) < 80 ? 'warning' : 'success'} aria-label={`${t.title} accuracy`} />
                                <Typography variant="caption">{t.accuracy}%</Typography>
                              </Stack>
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </Box>
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Job conversion" subtitle="All-time funnel from status history">
              {a.jobs.funnel[0].count === 0 ? (
                <EmptyState compact title="No applications yet" />
              ) : (
                <Chart option={{ tooltip: { trigger: 'item' }, series: [{ type: 'funnel', left: 10, right: 10, top: 8, bottom: 8, label: { formatter: '{b}: {c}' }, data: a.jobs.funnel.map((f) => ({ name: f.stage, value: f.count })) }] }} height={220} summary={`Funnel: ${a.jobs.funnel.map((f) => `${f.stage} ${f.count}`).join(', ')}`} />
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Habit consistency" subtitle={`${a.habits.rate}% overall (${a.habits.done}/${a.habits.scheduled})`}>
              {a.habits.perHabit.length === 0 ? (
                <EmptyState compact title="No active habits" />
              ) : (
                <Stack spacing={1.5}>
                  {a.habits.perHabit.map((h) => (
                    <LabeledProgress key={h.id} label={`${h.title} · ${h.done}/${h.scheduled}`} value={h.rate} color={h.rate >= 70 ? 'success' : h.rate >= 40 ? 'warning' : 'error'} />
                  ))}
                </Stack>
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="DSA solved by difficulty">
              {a.counts.problemsSolved === 0 ? (
                <EmptyState compact title="No problems solved in range" />
              ) : (
                <Chart option={{ ...pie(a.dsa.solvedByDifficulty.map((d) => ({ name: d.difficulty.toLowerCase(), value: d.count }))), tooltip: { trigger: 'item' }, color: ['#14B8A6', '#F59E0B', '#F43F5E'] }} height={220} summary={`Solved: ${a.dsa.solvedByDifficulty.map((d) => `${d.difficulty} ${d.count}`).join(', ')}`} />
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionCard title="Productivity score" subtitle="Weighted daily score (unplanned components excluded and renormalised)">
              {!a.productivity ? (
                <Typography variant="body2" color="text.secondary">
                  Score series is available for ranges up to 120 days.
                </Typography>
              ) : a.productivity.average === null ? (
                <EmptyState compact title="Nothing planned in this range" />
              ) : (
                scoreOption && <Chart option={scoreOption} height={220} summary={`Average productivity score ${a.productivity.average}`} />
              )}
            </SectionCard>
          </Grid>
          <Grid size={12}>
            <SectionCard title="Goal completion">
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {Object.keys(a.goals).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No goals yet.
                  </Typography>
                ) : (
                  Object.entries(a.goals).map(([k, v]) => <Chip key={k} label={`${k.toLowerCase()}: ${v}`} color={k === 'COMPLETED' ? 'success' : 'default'} />)
                )}
              </Stack>
            </SectionCard>
          </Grid>
        </Grid>
      )}
    </Box>
  );
}
