import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Chip,
  FormControlLabel,
  IconButton,
  InputAdornment,
  LinearProgress,
  List,
  ListItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import EditNoteRounded from '@mui/icons-material/EditNoteRounded';
import SchoolRounded from '@mui/icons-material/SchoolRounded';
import { useAiCourseQuery, useInstallAiCourseMutation, useStartSessionMutation, useUpdateAiCourseSettingsMutation, useUpdateTopicMutation } from '../api/endpoints';
import type { CourseLesson, CoursePhase, Topic } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, ErrorState, LoadingList, PageHeader, SectionCard, StatCard, useToast } from '../components/ui';
import { TopicDrawer } from '../components/TopicDrawer';
import { fmtDate } from '../lib/format';

const hrs = (m: number) => (m >= 600 ? `${Math.round(m / 60)} h` : `${Math.round((m / 60) * 10) / 10} h`);
const KIND_COLOR: Record<string, 'default' | 'primary' | 'secondary' | 'success'> = { Learn: 'primary', Build: 'secondary', Capstone: 'success' };

function useLessonActions() {
  const [update] = useUpdateTopicMutation();
  const toast = useToast();
  // Optimistic overrides so checkboxes react instantly.
  const [over, setOver] = useState<Record<string, boolean>>({});
  const setDone = (l: CourseLesson, done: boolean) => {
    setOver((o) => ({ ...o, [l.id]: done }));
    update({ id: l.id, status: done ? 'COMPLETED' : 'NOT_STARTED' })
      .unwrap()
      .then(() => done && toast(`Done: ${l.title}`))
      .catch((e) => {
        setOver((o) => ({ ...o, [l.id]: !done }));
        toast(errorMessage(e), 'error');
      });
  };
  const open = (l: CourseLesson) => {
    if (l.url) window.open(l.url, '_blank', 'noopener,noreferrer');
    if (l.status === 'NOT_STARTED') void update({ id: l.id, status: 'LEARNING' });
  };
  const isDone = (l: CourseLesson) => over[l.id] ?? l.done;
  return { setDone, open, isDone };
}

function PhaseCard({ p, selected, onClick }: { p: CoursePhase; selected: boolean; onClick: () => void }) {
  const theme = useTheme();
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <ButtonBase
      onClick={onClick}
      aria-pressed={selected}
      sx={{
        display: 'block',
        textAlign: 'left',
        p: 1.5,
        borderRadius: 2,
        border: 1,
        borderColor: selected ? 'primary.main' : 'divider',
        bgcolor: selected ? alpha(theme.palette.primary.main, 0.08) : 'background.paper',
        opacity: p.inJobPath ? 1 : 0.85,
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
        <Typography variant="body2" fontWeight={700} sx={{ lineHeight: 1.3 }}>
          {p.title}
        </Typography>
        {p.done === p.total && p.total > 0 ? <CheckRounded color="success" fontSize="small" /> : null}
      </Stack>
      <LinearProgress variant="determinate" value={pct} color={pct === 100 ? 'success' : 'primary'} sx={{ height: 6, borderRadius: 3, my: 1 }} />
      <Stack direction="row" justifyContent="space-between">
        <Typography variant="caption" color="text.secondary">
          {p.done}/{p.total} · {hrs(p.minutesTotal)}
        </Typography>
        {p.inJobPath && <Chip size="small" label="Job path" color="primary" variant="outlined" sx={{ height: 18, fontSize: 10 }} />}
      </Stack>
    </ButtonBase>
  );
}

export default function AiCoursePage() {
  const q = useAiCourseQuery();
  const [install, ins] = useInstallAiCourseMutation();
  const [settings] = useUpdateAiCourseSettingsMutation();
  const [startSession, ss] = useStartSessionMutation();
  const { setDone, open, isDone } = useLessonActions();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [hideDone, setHideDone] = useState(false);
  const [drawer, setDrawer] = useState<string | null>(null);
  const navigate = useNavigate();
  const toast = useToast();
  const d = q.data;

  const phases = useMemo(() => (d?.installed ? d.phases : []), [d]);
  const selectedId = params.get('phase') ?? (d?.installed ? (d.next?.phaseId ?? phases[0]?.id) : undefined);
  const selected = phases.find((p) => p.id === selectedId) ?? phases[0];
  const searchHits = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return null;
    return phases.flatMap((p) => p.lessons.filter((l) => l.title.toLowerCase().includes(s)).map((l) => ({ l, p })));
  }, [phases, search]);
  // TopicDrawer needs Topic-like objects for prerequisite pickers; lesson topics are enough.
  const drawerTopics = useMemo(() => phases.flatMap((p) => p.lessons.map((l) => ({ id: l.id, title: l.title, status: l.status }) as unknown as Topic)), [phases]);

  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!d) return <LoadingList rows={8} />;

  const header = (
    <PageHeader
      eyebrow="AI engineering course"
      title="AI Engineering from Scratch"
      subtitle={`Free, open-source course by ${d.source.author} (${d.source.licence} licence): maths → ML → deep learning → transformers → LLMs → RAG → MCP & tools → agents → production. Read each lesson on the course site, track it here.`}
      actions={
        <Button startIcon={<OpenInNewRounded />} href={d.source.site} target="_blank" rel="noopener noreferrer">
          Course site
        </Button>
      }
    />
  );

  if (!d.installed)
    return (
      <Box>
        {header}
        <EmptyState
          icon={<SchoolRounded />}
          title={`Add all ${d.phases} phases and ${d.lessons} lessons to LevelUp`}
          description="Creates a roadmap with one section per phase and one trackable lesson per page of the course. Your other roadmaps are not touched."
          action={
            <Button variant="contained" disabled={ins.isLoading} onClick={() => install().unwrap().then((r) => toast(`Added ${r.added} lessons`)).catch((e) => toast(errorMessage(e), 'error'))}>
              {ins.isLoading ? 'Adding…' : 'Add course'}
            </Button>
          }
        />
      </Box>
    );

  const s = d.stats;
  const next = d.next;
  const lessonRow = (l: CourseLesson, phaseTitle?: string) => {
    const done = isDone(l);
    return (
      <ListItem key={l.id} divider sx={{ gap: 1, py: 0.5, pl: 0.5, opacity: done ? 0.7 : 1 }} data-testid="course-lesson">
        <Checkbox checked={done} onChange={(_, v) => setDone(l, v)} slotProps={{ input: { 'aria-label': `Done: ${l.title}` } }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2" fontWeight={l.status === 'LEARNING' ? 700 : 500} sx={{ textDecoration: done ? 'line-through' : 'none' }}>
            {l.title}
          </Typography>
          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip size="small" label={l.kind} color={KIND_COLOR[l.kind] ?? 'default'} variant="outlined" sx={{ height: 18, fontSize: 10 }} />
            {l.minutes && (
              <Typography variant="caption" color="text.secondary">
                ~{l.minutes >= 120 ? hrs(l.minutes) : `${l.minutes} min`}
              </Typography>
            )}
            {l.status === 'LEARNING' && !done && <Chip size="small" label="In progress" color="warning" sx={{ height: 18, fontSize: 10 }} />}
            {phaseTitle && (
              <Typography variant="caption" color="text.secondary">
                · {phaseTitle}
              </Typography>
            )}
          </Stack>
        </Box>
        <Tooltip title={l.hasNotes ? 'Your notes' : 'Add notes'}>
          <IconButton size="small" onClick={() => setDrawer(l.id)} aria-label={`Notes for ${l.title}`} color={l.hasNotes ? 'primary' : 'default'}>
            <EditNoteRounded fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Open lesson">
          <IconButton size="small" onClick={() => open(l)} aria-label={`Open ${l.title}`} disabled={!l.url}>
            <OpenInNewRounded fontSize="small" />
          </IconButton>
        </Tooltip>
      </ListItem>
    );
  };

  return (
    <Box>
      {header}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, mb: 2 }}>
        <StatCard label={d.meta.path === 'job' ? 'Job path lessons' : 'All lessons'} value={`${s.done}/${s.total}`} progress={s.total ? (s.done / s.total) * 100 : 0} hint={`${s.allDone}/${s.allTotal} in the whole course`} color="primary" />
        <StatCard label="Time left" value={hrs(s.minutesLeft)} hint={`of ${hrs(s.minutesTotal)} (course estimates)`} color="info" />
        <StatCard label="This week" value={s.doneLast7} hint={s.doneToday ? `${s.doneToday} today` : 'none today yet'} color={s.doneToday ? 'success' : 'warning'} />
        <StatCard label="Finish at this pace" value={s.etaDate ? fmtDate(s.etaDate, true) : '—'} hint={s.etaDate ? `${s.perDay} lessons/day (last 14 days)` : 'shows after 5 lessons in 14 days'} color="success" />
      </Box>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '2fr 1fr' }, mb: 2 }}>
        <SectionCard title={next ? 'Continue' : 'Path complete 🎉'}>
          {next ? (
            <Stack spacing={1.25} data-testid="course-next">
              <Typography variant="caption" color="text.secondary">
                {next.phaseTitle} · {next.kind} · ~{next.minutes ?? '?'} min
              </Typography>
              <Typography variant="h6">{next.title}</Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Button variant="contained" startIcon={<OpenInNewRounded />} onClick={() => open(next)}>
                  Open lesson
                </Button>
                <Button
                  startIcon={<PlayArrowRounded />}
                  disabled={ss.isLoading}
                  onClick={() =>
                    startSession({ kind: 'FOCUS', topicId: next.id, label: `AI course: ${next.title}`, category: 'STUDY', plannedMinutes: Math.min(600, next.minutes ?? 60) })
                      .unwrap()
                      .then(() => {
                        open(next);
                        navigate('/focus');
                      })
                      .catch((e) => toast(errorMessage(e), 'error'))
                  }
                >
                  Start focus + open
                </Button>
                <Button color="success" startIcon={<CheckRounded />} onClick={() => setDone(next, true)}>
                  Mark done
                </Button>
              </Stack>
            </Stack>
          ) : (
            <Typography variant="body2">Every lesson in this path is done. Switch to “Everything” or pick a capstone project.</Typography>
          )}
        </SectionCard>
        <SectionCard title="How to follow it">
          <Stack spacing={1}>
            <ToggleButtonGroup size="small" exclusive value={d.meta.path} onChange={(_, v) => v && settings({ path: v })} aria-label="Learning path">
              <ToggleButton value="job">Job path (recommended)</ToggleButton>
              <ToggleButton value="all">Everything</ToggleButton>
            </ToggleButtonGroup>
            <Typography variant="caption" color="text.secondary">
              Job path = setup, maths, ML, deep learning, transformers, LLMs, LLM engineering, tools & MCP, agents and production — what AI-engineer interviews ask. Vision, speech, RL and the rest stay available.
            </Typography>
            <FormControlLabel control={<Switch checked={d.meta.autoRevisions} onChange={(_, v) => settings({ autoRevisions: v })} />} label="Spaced revisions for finished lessons" />
            <Typography variant="caption" color="text.secondary">
              Off by default so 500+ lessons do not flood your Revisions page. Turn on to review each finished lesson after 1, 3, 7… days.
            </Typography>
          </Stack>
        </SectionCard>
      </Box>

      <SectionCard title="Phases" subtitle="Pick a phase to see its lessons.">
        <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', md: 'repeat(4, 1fr)', xl: 'repeat(5, 1fr)' } }}>
          {phases.map((p) => (
            <PhaseCard key={p.id} p={p} selected={p.id === selected?.id && !searchHits} onClick={() => { setSearch(''); setParams({ phase: p.id }); }} />
          ))}
        </Box>
      </SectionCard>

      <SectionCard
        sx={{ mt: 2 }}
        title={searchHits ? `Search: ${searchHits.length} lesson${searchHits.length === 1 ? '' : 's'}` : selected?.title}
        subtitle={!searchHits && selected ? `${selected.done}/${selected.total} done · ${hrs(selected.minutesDone)} of ${hrs(selected.minutesTotal)}` : undefined}
        action={
          <Stack direction="row" spacing={1} alignItems="center">
            <FormControlLabel control={<Switch size="small" checked={hideDone} onChange={(_, v) => setHideDone(v)} />} label="Hide done" />
            <TextField
              size="small"
              placeholder="Search all lessons"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search lessons' } }}
            />
          </Stack>
        }
      >
        <List disablePadding>
          {searchHits
            ? searchHits.filter(({ l }) => !hideDone || !isDone(l)).slice(0, 100).map(({ l, p }) => lessonRow(l, p.title))
            : selected?.lessons.filter((l) => !hideDone || !isDone(l)).map((l) => lessonRow(l))}
        </List>
      </SectionCard>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
        Lesson list from the course site, checked {fmtDate(d.source.checkedOn)}. Lessons open on aiengineeringfromscratch.com; your progress and notes stay in LevelUp. Source code: {d.source.repo}
      </Typography>
      <TopicDrawer topicId={drawer} onClose={() => setDrawer(null)} allTopics={drawerTopics} />
    </Box>
  );
}
