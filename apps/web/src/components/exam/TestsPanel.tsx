import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import AssessmentRounded from '@mui/icons-material/AssessmentRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import QuizRounded from '@mui/icons-material/QuizRounded';
import { useAttemptsQuery, useCreateTestMutation, useDeleteTestMutation, useStartAttemptMutation, useTestsQuery } from '../../api/endpoints';
import type { Subject } from '../../api/types';
import { apiError, errorMessage } from '../../api/base';
import { EmptyState, QueryState, SectionCard, useConfirm, useToast } from '../ui';
import { Chart } from '../Chart';
import { TopicPicker } from '../TopicPicker';
import { fmtDateTime } from '../../lib/format';

const TYPES = [
  { v: 'FULL_MOCK', label: 'Full mock (100 Q · 120 min · 80/20)', hint: 'Exam pattern: reviewed questions only, +1 / −0.25 / 0' },
  { v: 'SUBJECT', label: 'Subject-wise test', hint: 'Pick one or more subjects' },
  { v: 'TOPIC', label: 'Topic quiz', hint: 'Pick a topic' },
  { v: 'DIAGNOSTIC', label: 'Diagnostic (50 Q · 60 min)', hint: '40 technical spread across every subject + 10 general — your baseline' },
  { v: 'CUSTOM', label: 'Custom practice set', hint: 'Any section, any size' },
];

export function TestsPanel({ subjects, roadmapId }: { subjects: Subject[]; roadmapId: string }) {
  const tests = useTestsQuery();
  const attempts = useAttemptsQuery();
  const [create, c] = useCreateTestMutation();
  const [start] = useStartAttemptMutation();
  const [remove] = useDeleteTestMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ type: 'FULL_MOCK', subjectIds: [] as string[], topicId: null as string | null, section: '', count: 25, durationMinutes: 30, includeDrafts: false, prioritiseWeak: false, title: '' });
  const [shortage, setShortage] = useState<Record<string, { available: number; required: number }> | null>(null);

  const begin = async (testId: string) => {
    try {
      const a = await start(testId).unwrap();
      navigate(`/exam/attempt/${a.id}`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const submit = async () => {
    setShortage(null);
    try {
      const t = await create({
        type: f.type,
        title: f.title || undefined,
        subjectIds: f.type === 'SUBJECT' ? f.subjectIds : [],
        topicIds: f.type === 'TOPIC' && f.topicId ? [f.topicId] : [],
        section: f.section || null,
        count: f.type === 'DIAGNOSTIC' ? Math.min(50, f.count) : f.count,
        durationMinutes: f.durationMinutes,
        includeDrafts: f.includeDrafts,
        prioritiseWeak: f.prioritiseWeak,
      }).unwrap();
      setOpen(false);
      toast('Test created');
      void begin(t.id);
    } catch (e) {
      const err = apiError(e);
      if (err?.code === 'INSUFFICIENT_QUESTIONS') setShortage(err.details as Record<string, { available: number; required: number }>);
      else toast(errorMessage(e), 'error');
    }
  };

  const history = useMemo(
    () => ((attempts.data ?? []) as { id: string; status: string; submittedAt: string; score: number; maxScore: number; test: { title: string; type: string } }[]).filter((a) => a.status === 'SUBMITTED').reverse(),
    [attempts.data],
  );
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      legend: { data: ['Score %', 'Target 85%'] },
      xAxis: { type: 'category', data: history.map((a) => new Date(a.submittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })) },
      yAxis: { type: 'value', min: -25, max: 100, axisLabel: { formatter: '{value}%' } },
      series: [
        { name: 'Score %', type: 'line', smooth: true, symbolSize: 8, data: history.map((a) => (a.maxScore ? Math.round((a.score / a.maxScore) * 1000) / 10 : 0)) },
        { name: 'Target 85%', type: 'line', symbol: 'none', lineStyle: { type: 'dashed' }, data: history.map(() => 85) },
      ],
    }),
    [history],
  );

  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, lg: 7 }}>
        <SectionCard
          title="Tests"
          action={
            <Button variant="contained" size="small" startIcon={<AddRounded />} onClick={() => (setShortage(null), setOpen(true))}>
              New test
            </Button>
          }
        >
          <QueryState q={tests} empty={<EmptyState compact icon={<QuizRounded />} title="No tests yet" description="Create a full mock or a subject/topic test. Questions are frozen into a snapshot when you start." />}>
            {(list) => (
              <List disablePadding>
                {list.map((t) => {
                  const open = t.attempts.find((a) => a.status === 'IN_PROGRESS' && new Date(a.deadlineAt) > new Date());
                  const best = t.attempts.filter((a) => a.score !== null).reduce<number | null>((m, a) => (m === null || (a.score ?? 0) > m ? a.score : m), null);
                  return (
                    <ListItem
                      key={t.id}
                      divider
                      secondaryAction={
                        <Stack direction="row" spacing={0.5}>
                          <Button size="small" variant={open ? 'contained' : 'outlined'} startIcon={<PlayArrowRounded />} onClick={() => void begin(t.id)}>
                            {open ? 'Resume' : t.attempts.length ? 'Retake' : 'Start'}
                          </Button>
                          <IconButton size="small" aria-label="Archive test" onClick={async () => (await confirm({ title: 'Archive this test?', description: 'Attempts and results are kept.', confirmLabel: 'Archive' })) && remove({ id: t.id })}>
                            <DeleteOutlineRounded fontSize="small" />
                          </IconButton>
                        </Stack>
                      }
                      sx={{ pr: 22 }}
                    >
                      <ListItemText
                        primary={t.title}
                        secondary={`${t._count.questions} Q · ${Math.round(t.durationSeconds / 60)} min · ${t.attempts.length} attempt${t.attempts.length === 1 ? '' : 's'}${best !== null ? ` · best ${best}` : ''}`}
                      />
                    </ListItem>
                  );
                })}
              </List>
            )}
          </QueryState>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, lg: 5 }}>
        <Stack spacing={2}>
          <SectionCard title="Score trend" subtitle="All submitted tests, as % of max">
            {history.length === 0 ? (
              <EmptyState compact title="No results yet" description="Your score history appears after the first submission." />
            ) : (
              <Chart option={option} height={220} summary={`Score history: ${history.map((h) => `${h.test.title} ${h.score}/${h.maxScore}`).join('; ')}`} />
            )}
          </SectionCard>
          <SectionCard title="Recent attempts">
            {history.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No attempts yet.
              </Typography>
            ) : (
              <List dense disablePadding>
                {[...history].reverse().slice(0, 8).map((a) => (
                  <ListItem
                    key={a.id}
                    divider
                    secondaryAction={
                      <Tooltip title="Results & solutions">
                        <IconButton size="small" aria-label="View results" onClick={() => navigate(`/exam/results/${a.id}`)}>
                          <AssessmentRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    }
                  >
                    <ListItemText primary={`${a.score} / ${a.maxScore}`} secondary={`${a.test.title} · ${fmtDateTime(a.submittedAt)}`} />
                  </ListItem>
                ))}
              </List>
            )}
          </SectionCard>
        </Stack>
      </Grid>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>New test</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField select label="Type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, durationMinutes: e.target.value === 'DIAGNOSTIC' ? 60 : f.durationMinutes, count: e.target.value === 'DIAGNOSTIC' ? 50 : f.count })} helperText={TYPES.find((t) => t.v === f.type)?.hint}>
              {TYPES.map((t) => (
                <MenuItem key={t.v} value={t.v}>
                  {t.label}
                </MenuItem>
              ))}
            </TextField>
            {f.type === 'SUBJECT' && (
              <TextField select label="Subjects" value={f.subjectIds} onChange={(e) => setF({ ...f, subjectIds: (typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value) as string[] })} slotProps={{ select: { multiple: true, renderValue: (v) => (v as string[]).map((id) => subjects.find((s) => s.id === id)?.title).join(', ') } }}>
                {subjects.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.title}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {f.type === 'TOPIC' && <TopicPicker roadmapId={roadmapId} value={f.topicId} onChange={(id) => setF({ ...f, topicId: id })} />}
            {f.type !== 'FULL_MOCK' && f.type !== 'DIAGNOSTIC' && (
              <Grid container spacing={2}>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <TextField type="number" label="Questions" value={f.count} onChange={(e) => setF({ ...f, count: Number(e.target.value) })} slotProps={{ htmlInput: { min: 1, max: 200 } }} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <TextField type="number" label="Minutes" value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: Number(e.target.value) })} slotProps={{ htmlInput: { min: 1, max: 300 } }} />
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField select label="Section" value={f.section} onChange={(e) => setF({ ...f, section: e.target.value })}>
                    <MenuItem value="">Both</MenuItem>
                    <MenuItem value="TECHNICAL">Technical</MenuItem>
                    <MenuItem value="GENERAL">General</MenuItem>
                  </TextField>
                </Grid>
              </Grid>
            )}
            {f.type !== 'FULL_MOCK' && f.type !== 'DIAGNOSTIC' && (
              <Stack>
                <FormControlLabel control={<Switch checked={f.includeDrafts} onChange={(e) => setF({ ...f, includeDrafts: e.target.checked })} />} label="Include draft (unreviewed) questions" />
                <FormControlLabel control={<Switch checked={f.prioritiseWeak} onChange={(e) => setF({ ...f, prioritiseWeak: e.target.checked })} />} label="Prioritise questions from my mistake notebook" />
              </Stack>
            )}
            <TextField label="Title (optional)" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            {shortage && (
              <Alert severity="warning">
                Not enough eligible questions:
                <Box component="ul" sx={{ m: 0, pl: 2 }}>
                  {Object.entries(shortage).map(([k, v]) => (
                    <li key={k}>
                      {k}: {v.available} available, {v.required} required
                    </li>
                  ))}
                </Box>
                Review drafts in the Question bank, import more, or lower the count. LevelUp never pads a test with fake questions.
              </Alert>
            )}
            <Chip size="small" variant="outlined" label="Marking: +1 correct · −0.25 wrong · 0 unanswered" sx={{ alignSelf: 'flex-start' }} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={c.isLoading || (f.type === 'SUBJECT' && !f.subjectIds.length) || (f.type === 'TOPIC' && !f.topicId)} onClick={() => void submit()}>
            Create & start
          </Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
