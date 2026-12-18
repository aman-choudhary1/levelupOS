import { useEffect, useMemo, useState } from 'react';
import { Box, Button, Grid, IconButton, List, ListItemButton, ListItemText, Rating, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import SentimentVeryDissatisfiedRounded from '@mui/icons-material/SentimentVeryDissatisfiedRounded';
import SentimentDissatisfiedRounded from '@mui/icons-material/SentimentDissatisfiedRounded';
import SentimentNeutralRounded from '@mui/icons-material/SentimentNeutralRounded';
import SentimentSatisfiedRounded from '@mui/icons-material/SentimentSatisfiedRounded';
import SentimentVerySatisfiedRounded from '@mui/icons-material/SentimentVerySatisfiedRounded';
import { addDays, startOfWeek } from '@levelup/shared';
import { useDailyReviewQuery, useDailyReviewsQuery, useMeQuery, useSaveDailyReviewMutation, useSaveWeeklyReviewMutation, useWeeklyReviewQuery } from '../api/endpoints';
import { errorMessage } from '../api/base';
import { LoadingList, PageHeader, SectionCard, StatCard, useToast } from '../components/ui';
import { MarkdownEditor } from '../components/Markdown';
import { Chart } from '../components/Chart';
import { fmtDate, fmtLongDay, minutesLabel, todayIso } from '../lib/format';

const MOODS = [
  <SentimentVeryDissatisfiedRounded key={1} />,
  <SentimentDissatisfiedRounded key={2} />,
  <SentimentNeutralRounded key={3} />,
  <SentimentSatisfiedRounded key={4} />,
  <SentimentVerySatisfiedRounded key={5} />,
];

function Daily({ today }: { today: string }) {
  const [date, setDate] = useState(today);
  const q = useDailyReviewQuery(date);
  const recent = useDailyReviewsQuery({ from: addDays(today, -30), to: today });
  const [save, s] = useSaveDailyReviewMutation();
  const toast = useToast();
  const empty = { mood: null as number | null, energy: null as number | null, highlights: '', obstacles: '', nextSteps: '', gratitude: '', journal: '' };
  const [f, setF] = useState(empty);
  useEffect(() => {
    const d = q.data as Record<string, unknown> | null | undefined;
    setF(d ? { mood: (d.mood as number) ?? null, energy: (d.energy as number) ?? null, highlights: (d.highlights as string) ?? '', obstacles: (d.obstacles as string) ?? '', nextSteps: (d.nextSteps as string) ?? '', gratitude: (d.gratitude as string) ?? '', journal: (d.journal as string) ?? '' } : empty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, date]);
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 8 }}>
        <SectionCard
          title={fmtLongDay(date)}
          action={
            <Stack direction="row">
              <IconButton aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
                <ChevronLeftRounded />
              </IconButton>
              <IconButton aria-label="Next day" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}>
                <ChevronRightRounded />
              </IconButton>
            </Stack>
          }
        >
          {q.isLoading ? (
            <LoadingList />
          ) : (
            <Stack spacing={2}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={4}>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Mood
                  </Typography>
                  <Rating value={f.mood} onChange={(_, v) => setF({ ...f, mood: v })} IconContainerComponent={({ value, ...props }) => <span {...props}>{MOODS[value - 1]}</span>} highlightSelectedOnly aria-label="Mood" />
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Energy
                  </Typography>
                  <Rating value={f.energy} onChange={(_, v) => setF({ ...f, energy: v })} aria-label="Energy" />
                </Box>
              </Stack>
              <TextField label="Highlights — what went well?" multiline minRows={2} value={f.highlights} onChange={(e) => setF({ ...f, highlights: e.target.value })} />
              <TextField label="Obstacles — what got in the way?" multiline minRows={2} value={f.obstacles} onChange={(e) => setF({ ...f, obstacles: e.target.value })} />
              <TextField label="Tomorrow’s top 3" multiline minRows={2} value={f.nextSteps} onChange={(e) => setF({ ...f, nextSteps: e.target.value })} />
              <TextField label="Grateful for" value={f.gratitude} onChange={(e) => setF({ ...f, gratitude: e.target.value })} />
              <MarkdownEditor label="Journal" value={f.journal} onChange={(v) => setF({ ...f, journal: v })} minRows={6} placeholder="Free writing…" />
              <Button
                variant="contained"
                disabled={s.isLoading}
                sx={{ alignSelf: 'flex-start' }}
                onClick={() =>
                  save({ date, ...f })
                    .unwrap()
                    .then(() => toast('Journal saved'))
                    .catch((e) => toast(errorMessage(e), 'error'))
                }
              >
                Save entry
              </Button>
            </Stack>
          )}
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 4 }}>
        <SectionCard title="Last 30 days">
          {(recent.data ?? []).length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No entries yet. A two-minute reflection each evening compounds.
            </Typography>
          ) : (
            <List dense disablePadding>
              {(recent.data ?? []).map((r) => (
                <ListItemButton key={String(r.id)} selected={r.date === date} onClick={() => setDate(String(r.date))}>
                  <ListItemText primary={fmtDate(String(r.date))} secondary={String(r.highlights ?? '').slice(0, 80) || '—'} />
                  {typeof r.mood === 'number' && <Box sx={{ color: 'text.secondary' }}>{MOODS[(r.mood as number) - 1]}</Box>}
                </ListItemButton>
              ))}
            </List>
          )}
        </SectionCard>
      </Grid>
    </Grid>
  );
}

function Weekly({ today }: { today: string }) {
  const [week, setWeek] = useState(startOfWeek(today));
  const q = useWeeklyReviewQuery(week);
  const [save, s] = useSaveWeeklyReviewMutation();
  const toast = useToast();
  const [f, setF] = useState({ rating: null as number | null, wins: '', challenges: '', lessons: '', nextWeekFocus: '' });
  const d = q.data as
    | {
        weekStart: string;
        weekEnd: string;
        review: Record<string, unknown> | null;
        stats: { studyMinutes: number; days: { date: string; minutes: number }[]; byRoadmap: { title: string; minutes: number }[]; tasksPlanned: number; tasksCompleted: number; topicsCompleted: number; revisionsDone: number; problemsSolved: number; questionsAnswered: number; applications: number; habits: { rate: number; done: number; scheduled: number }; attempts: { title: string; score: number; maxScore: number }[] };
      }
    | undefined;
  useEffect(() => {
    const r = d?.review;
    setF({ rating: (r?.rating as number) ?? null, wins: (r?.wins as string) ?? '', challenges: (r?.challenges as string) ?? '', lessons: (r?.lessons as string) ?? '', nextWeekFocus: (r?.nextWeekFocus as string) ?? '' });
  }, [d?.review, week]);
  const option = useMemo(
    () =>
      d && {
        tooltip: { trigger: 'axis', valueFormatter: (v: number) => minutesLabel(v) },
        xAxis: { type: 'category', data: d.stats.days.map((x) => fmtDate(x.date, true)) },
        yAxis: { type: 'value' },
        series: [{ type: 'bar', data: d.stats.days.map((x) => x.minutes), barMaxWidth: 26, itemStyle: { borderRadius: [6, 6, 0, 0] } }],
      },
    [d],
  );
  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
        <IconButton aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}>
          <ChevronLeftRounded />
        </IconButton>
        <IconButton aria-label="Next week" disabled={addDays(week, 7) > today} onClick={() => setWeek(addDays(week, 7))}>
          <ChevronRightRounded />
        </IconButton>
        <Typography variant="h3">
          Week of {fmtDate(week)}
        </Typography>
      </Stack>
      {q.isLoading || !d ? (
        <LoadingList />
      ) : (
        <Grid container spacing={2}>
          <Grid size={12}>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)', xl: 'repeat(6, 1fr)' } }}>
              <StatCard label="Study" value={minutesLabel(d.stats.studyMinutes)} />
              <StatCard label="Tasks done" value={`${d.stats.tasksCompleted}/${d.stats.tasksPlanned}`} color="success" />
              <StatCard label="Topics completed" value={d.stats.topicsCompleted} color="primary" />
              <StatCard label="Revisions" value={d.stats.revisionsDone} color="info" />
              <StatCard label="DSA solved" value={d.stats.problemsSolved} color="warning" />
              <StatCard label="Habit consistency" value={`${d.stats.habits.rate}%`} hint={`${d.stats.habits.done}/${d.stats.habits.scheduled}`} color="success" />
            </Box>
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <SectionCard title="Focus this week">
              {option && <Chart option={option} height={200} summary={`Study minutes this week: ${d.stats.days.map((x) => x.minutes).join(', ')}`} />}
              {d.stats.byRoadmap.map((r) => (
                <Typography key={r.title} variant="body2" color="text.secondary">
                  {r.title}: {minutesLabel(r.minutes)}
                </Typography>
              ))}
              {d.stats.attempts.length > 0 && (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  Tests: {d.stats.attempts.map((a) => `${a.title} ${a.score}/${a.maxScore}`).join(' · ')}
                </Typography>
              )}
            </SectionCard>
          </Grid>
          <Grid size={{ xs: 12, md: 7 }}>
            <SectionCard title="Reflection">
              <Stack spacing={2}>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    How was the week?
                  </Typography>
                  <Rating value={f.rating} onChange={(_, v) => setF({ ...f, rating: v })} aria-label="Week rating" />
                </Box>
                <TextField label="Wins" multiline minRows={2} value={f.wins} onChange={(e) => setF({ ...f, wins: e.target.value })} />
                <TextField label="Challenges" multiline minRows={2} value={f.challenges} onChange={(e) => setF({ ...f, challenges: e.target.value })} />
                <TextField label="Lessons" multiline minRows={2} value={f.lessons} onChange={(e) => setF({ ...f, lessons: e.target.value })} />
                <TextField label="Focus for next week" multiline minRows={2} value={f.nextWeekFocus} onChange={(e) => setF({ ...f, nextWeekFocus: e.target.value })} />
                <Button variant="contained" disabled={s.isLoading} sx={{ alignSelf: 'flex-start' }} onClick={() => save({ weekStart: week, ...f }).unwrap().then(() => toast('Weekly review saved'))}>
                  Save review
                </Button>
              </Stack>
            </SectionCard>
          </Grid>
        </Grid>
      )}
    </Box>
  );
}

export default function JournalPage() {
  const me = useMeQuery();
  const today = todayIso(me.data?.user.timezone);
  const [tab, setTab] = useState(0);
  return (
    <Box>
      <PageHeader eyebrow="Reflect" title="Journal" subtitle="Daily reflection and a weekly review pre-filled with your real numbers." />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label="Daily journal" />
        <Tab label="Weekly review" />
      </Tabs>
      {tab === 0 ? <Daily today={today} /> : <Weekly today={today} />}
    </Box>
  );
}
