import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { Weekly } from '../components/Weekly';
import { orderCourse, type CoursePath, developerKeys, developerPath } from '@levelup/shared';
import { AiTrack } from '../components/AiTrack';
import { AiReader } from '../components/AiReader';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  Card,
  MenuItem,
  Accordion,
  AccordionSummary,
  AccordionDetails,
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
  Tooltip,
  Typography,
} from '@mui/material';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import EditNoteRounded from '@mui/icons-material/EditNoteRounded';
import SchoolRounded from '@mui/icons-material/SchoolRounded';
import {
  useAiCourseQuery,
  useInstallAiCourseMutation,
  useStartSessionMutation,
  useUpdateAiCourseSettingsMutation,
  useUpdateTopicMutation,
} from '../api/endpoints';
import type { CourseLesson, Topic } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, ErrorState, LoadingList, PageHeader, useToast } from '../components/ui';
import { TopicDrawer } from '../components/TopicDrawer';
import { fmtDate } from '../lib/format';

const hrs = (m: number) => (m >= 600 ? `${Math.round(m / 60)} h` : `${Math.round((m / 60) * 10) / 10} h`);
const KIND_COLOR: Record<string, 'default' | 'primary' | 'secondary' | 'success'> = {
  Learn: 'primary',
  Build: 'secondary',
  Capstone: 'success',
};

function useLessonActions() {
  const [params, setParams] = useSearchParams();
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
    const target = new URLSearchParams(params);
    target.set('lesson', l.id);
    setParams(target);
    window.scrollTo(0, 0);
    if (l.status === 'NOT_STARTED')
      void update({ id: l.id, status: 'LEARNING' })
        .unwrap()
        .catch((e) => toast(errorMessage(e), 'error'));
  };
  const isDone = (l: CourseLesson) => over[l.id] ?? l.done;
  return { setDone, open, isDone };
}

export default function AiCoursePage() {
  const q = useAiCourseQuery();
  const [install, ins] = useInstallAiCourseMutation();
  const [settings, changing] = useUpdateAiCourseSettingsMutation();
  const [startSession, ss] = useStartSessionMutation();
  const { setDone, open, isDone } = useLessonActions();
  const [params, setParams] = useSearchParams();
  // Keep typing synchronous while React Router updates the search parameters.
  const [draft, setDraft] = useState<string>();
  const clearFilters = () => {
    setParams({});
    setDraft(undefined);
  };
  const [drawer, setDrawer] = useState<string | null>(null);

  const toast = useToast();
  const d = q.data;

  const phases = useMemo(() => (d?.installed ? d.phases : []), [d]);
  const drawerTopics = useMemo(
    () => phases.flatMap((p) => p.lessons.map((l) => ({ id: l.id, title: l.title, status: l.status }) as unknown as Topic)),
    [phases],
  );

  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!d) return <LoadingList rows={8} />;

  const header = (
    <PageHeader
      eyebrow="AI engineering course"
      title="AI Engineering from Scratch"
      subtitle={`Course by ${d.source.author} · MIT. Read, test your understanding and build a portfolio inside LevelUpOS.`}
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
            <Button
              variant="contained"
              disabled={ins.isLoading}
              onClick={() =>
                install()
                  .unwrap()
                  .then((r) => toast(`Added ${r.added} lessons`))
                  .catch((e) => toast(errorMessage(e), 'error'))
              }
            >
              {ins.isLoading ? 'Adding…' : 'Add course'}
            </Button>
          }
        />
      </Box>
    );

  const s = d.stats;
  const next = d.next;
  const path = d.meta.path;
  const all = phases.flatMap((p) => p.lessons.map((l) => ({ ...l, phaseId: p.id, phaseTitle: p.title, inJobPath: p.inJobPath })));
  const scoped = orderCourse(all, path);
  const view = ['projects', 'review'].includes(params.get('view') ?? '') ? params.get('view') : 'path';
  const field = (k: string) => params.get(k) ?? '';
  const change = (k: string, v: string) => {
    const t = new URLSearchParams(params);
    if (v) t.set(k, v);
    else t.delete(k);
    setParams(t, { replace: true });
  };
  const weak = (l: CourseLesson) => (l.evidence.score ?? 100) < 80 || l.evidence.reviews === 0;
  const due = (l: CourseLesson) => !!l.evidence.due && l.evidence.due <= d.today;
  const checks: Record<string, (l: CourseLesson) => boolean> = {
    'Not started': (l) => l.status === 'NOT_STARTED',
    'In progress': (l) => l.status === 'LEARNING',
    Completed: (l) => l.done,
    'Needs practice': weak,
    'Review due': due,
    'With notes': (l) => l.hasNotes,
    'With quiz': (l) => !!l.quizCount,
    'Assignment saved': (l) => !!l.evidence.assignment,
    'Job Ready picks': (l) => developerKeys.includes(l.key),
  };
  const keywords = field('q').toLowerCase().trim().split(/\s+/);
  const filtered = ['q', 'phase', 'kind', 'status', 'length', 'sort'].some((k) => field(k));
  const rows = scoped.filter(
    (l) =>
      keywords.every((w) => (l.title + ' ' + l.phaseTitle + ' ' + l.key).toLowerCase().includes(w)) &&
      (!field('phase') || field('phase') === l.phaseId) &&
      (!field('kind') || field('kind') === l.kind) &&
      (checks[field('status')]?.(l) ?? true) &&
      (!field('length') ||
        (l.minutes &&
          (field('length') === '≤ 30 min'
            ? l.minutes <= 30
            : field('length') === '31–60 min'
              ? l.minutes > 30 && l.minutes <= 60
              : l.minutes > 60))),
  );
  if (field('sort') === 'Shortest first') rows.sort((a, b) => (a.minutes ?? Infinity) - (b.minutes ?? Infinity));
  if (field('sort') === 'Lowest score') rows.sort((a, b) => (a.evidence.score ?? 101) - (b.evidence.score ?? 101));
  if (field('sort') === 'Title A–Z') rows.sort((a, b) => a.title.localeCompare(b.title));
  const byKey = new Map(all.map((l) => [l.key, l]));
  const current = all.find((l) => l.id === params.get('lesson'));
  const goBack = () => {
    const target = new URLSearchParams(params);
    target.delete('lesson');
    setParams(target);
    window.scrollTo(0, 0);
  };
  const topicDrawer = <TopicDrawer topicId={drawer} onClose={() => setDrawer(null)} allTopics={drawerTopics} />;
  if (current) {
    // Preserve the currently chosen route when opening a lesson from the complete catalog.
    const list = scoped.includes(current) ? scoped : all;
    const previous = list[list.indexOf(current) - 1];
    const following = list.slice(list.indexOf(current) + 1).find((l) => !l.done);
    const unit = developerPath.find((u) => u.lessons.includes(current.key));
    const lab = unit?.lessons.some((k) => byKey.get(k)?.evidence.lab);
    const shown = lab ? { ...current, evidence: { ...current.evidence, lab: true } } : current;
    return (
      <>
        <AiReader
          key={current.id}
          lesson={shown}
          previous={previous ? () => open(previous) : undefined}
          back={goBack}
          after={following ? () => open(following) : undefined}
          notes={() => setDrawer(current.id)}
        />
        {topicDrawer}
      </>
    );
  }
  const selectPath = async (path: CoursePath) => {
    try {
      await settings({ path }).unwrap();
      clearFilters();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const lessonRow = (l: CourseLesson, phaseTitle?: string) => {
    const done = isDone(l);
    return (
      <ListItem key={l.id} divider sx={{ gap: 1, py: 0.5, pl: 0.5, opacity: done ? 0.7 : 1 }} data-testid="course-lesson">
        <Checkbox checked={done} onChange={(_, v) => setDone(l, v)} slotProps={{ input: { 'aria-label': `Done: ${l.title}` } }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2" fontWeight={l.status === 'LEARNING' ? 700 : 500} sx={{ textDecoration: done ? 'line-through' : 'none' }}>
            <Button sx={{ textAlign: 'left', p: 0, justifyContent: 'flex-start' }} onClick={() => open(l)}>
              {l.title}
            </Button>
            {l.evidence.score !== undefined ? ' · ' + l.evidence.score + '%' : ''}
            {due(l) ? ' · Review due' : ''}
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
          <IconButton
            size="small"
            onClick={() => setDrawer(l.id)}
            aria-label={`Notes for ${l.title}`}
            color={l.hasNotes ? 'primary' : 'default'}
          >
            <EditNoteRounded fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Read in LevelUp">
          <IconButton size="small" onClick={() => open(l)} aria-label={`Open ${l.title}`} disabled={!l.url}>
            <OpenInNewRounded fontSize="small" />
          </IconButton>
        </Tooltip>
      </ListItem>
    );
  };

  const names = { deep: 'Deep Mastery', developer: 'Job Ready', job: 'Job path', all: 'Everything' };
  const companion = path === 'developer' ? 'deep' : 'developer';
  const meter = (p: CoursePath) => {
    const lessons = orderCourse(all, p),
      count = lessons.filter((l) => l.done).length;
    return (
      <Box key={p}>
        <Stack direction="row" justifyContent="space-between">
          <Typography variant="body2" fontWeight={700}>
            {names[p]}
          </Typography>
          <Typography variant="body2">
            {count}/{lessons.length}
          </Typography>
        </Stack>
        <LinearProgress
          variant="determinate"
          value={(100 * count) / (lessons.length || 1)}
          color={p === path ? 'primary' : 'success'}
          sx={{ mt: 0.7, height: 7, borderRadius: 4 }}
        />
      </Box>
    );
  };
  const select = (k: string, label: string, options: string[]) => (
    <TextField select size="small" label={label} value={field(k)} onChange={(e) => change(k, e.target.value)}>
      <MenuItem value="">All</MenuItem>
      {options.map((o) => (
        <MenuItem key={o} value={o}>
          {o}
        </MenuItem>
      ))}
    </TextField>
  );
  const groups = new Map<string, typeof all>();
  for (const l of scoped) {
    const title =
      path === 'deep' && l.key === '2/what-is-machine-learning' ? 'Start here · ML in practice' : l.phaseTitle.replace(/^\d+\.\s*/, '');
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title)!.push(l);
  }
  return (
    <Box>
      {header}
      <Stack direction="row" gap={0.75} flexWrap="wrap" mb={2}>
        {(['deep', 'developer'] as const).map((p) => (
          <Button
            key={p}
            variant={view === 'path' && path === p ? 'contained' : 'outlined'}
            disabled={changing.isLoading}
            onClick={() => selectPath(p)}
          >
            {names[p]}
          </Button>
        ))}
        <Button variant={view === 'projects' ? 'contained' : 'outlined'} onClick={() => setParams({ view: 'projects' })}>
          Projects · {all.filter((l) => l.kind === 'Capstone').length}
        </Button>
        <Button variant={view === 'review' ? 'contained' : 'outlined'} onClick={() => setParams({ view: 'review' })}>
          Review · {scoped.filter(due).length}
        </Button>
        {(['job', 'all'] as const).map((p) => (
          <Button
            key={p}
            variant={view === 'path' && path === p ? 'contained' : 'text'}
            disabled={changing.isLoading}
            onClick={() => selectPath(p)}
          >
            {names[p]}
          </Button>
        ))}
      </Stack>
      {view === 'projects' ? (
        <AiTrack projects all={all} open={open} />
      ) : view === 'review' ? (
        <Weekly lessons={scoped} today={d.today} open={open} weak={weak} due={due} path={names[path]} />
      ) : (
        <Stack gap={2}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.8fr 1fr' }, gap: 2 }}>
            <Card
              sx={{
                position: 'relative',
                background: 'linear-gradient(115deg,#151c41,#42349b)',
                color: 'white',
                p: { xs: 2, sm: 3 },
                display: 'grid',
                alignItems: 'center',
              }}
            >
              <svg aria-hidden="true" viewBox="0 0 200 180" style={{ position: 'absolute', right: -25, width: 195, opacity: 0.28 }}>
                {[0, 1, 2, 3].map((i) => (
                  <g key={i}>
                    {[0, 1, 2, 3].map((j) => (
                      <g key={j}>
                        {i < 3 &&
                          [0, 1, 2, 3].map((k) => (
                            <line
                              key={k}
                              x1={i * 55}
                              y1={j * 40 + 15 + (i % 2) * 20}
                              x2={(i + 1) * 55}
                              y2={k * 40 + 15 + (1 - (i % 2)) * 20}
                              stroke="#b3caff"
                              strokeWidth=".7"
                            />
                          ))}
                        <circle cx={i * 55} cy={j * 40 + 15 + (i % 2) * 20} r="5" fill="#92fcff" />
                      </g>
                    ))}
                  </g>
                ))}
              </svg>
              {next ? (
                <Stack spacing={1.4} data-testid="course-next" sx={{ position: 'relative' }}>
                  <Typography variant="overline" sx={{ color: '#a5ffec' }}>
                    Up next · {next.phaseTitle}
                  </Typography>
                  <Typography variant="h5">{next.title}</Typography>
                  <Typography variant="body2">
                    {next.kind} · {next.minutes ? next.minutes + ' min' : 'Self-paced'} · {hrs(s.minutesLeft)} left in this path
                  </Typography>
                  <Stack direction="row" gap={1} flexWrap="wrap">
                    <Button
                      variant="contained"
                      sx={{ bgcolor: 'white', color: '#27205a', '&:hover': { bgcolor: '#defaff' } }}
                      startIcon={<PlayArrowRounded />}
                      onClick={() => open(next)}
                    >
                      Open lesson
                    </Button>
                    <Button
                      color="inherit"
                      startIcon={<PlayArrowRounded />}
                      disabled={ss.isLoading}
                      onClick={() =>
                        startSession({
                          kind: 'FOCUS',
                          topicId: next.id,
                          label: `AI course: ${next.title}`,
                          category: 'STUDY',
                          plannedMinutes: Math.min(600, next.minutes ?? 60),
                        })
                          .unwrap()
                          .then(() => {
                            open(next);
                            toast('Timer running. Finish in Focus.');
                          })
                          .catch((e) => toast(errorMessage(e), 'error'))
                      }
                    >
                      Start focus
                    </Button>
                    <Button color="inherit" startIcon={<CheckRounded />} onClick={() => setDone(next, true)}>
                      Mark done
                    </Button>
                  </Stack>
                </Stack>
              ) : (
                <Typography>Path complete! Pick a portfolio project or revisit a weak topic.</Typography>
              )}
            </Card>
            <Card sx={{ p: 2.25 }}>
              <Stack gap={1.4}>
                {meter(path)}
                {meter(companion)}
                <Typography variant="caption">
                  {s.doneLast7} completed in 7 days · {scoped.filter(weak).length} need practice
                  {s.etaDate ? ' · ETA ' + fmtDate(s.etaDate, true) : ''}
                </Typography>
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={d.meta.autoRevisions}
                      disabled={changing.isLoading}
                      onChange={(_, v) =>
                        settings({ autoRevisions: v })
                          .unwrap()
                          .catch((e) => toast(errorMessage(e), 'error'))
                      }
                    />
                  }
                  label={<Typography variant="caption">Add finished lessons to Revisions</Typography>}
                />
              </Stack>
            </Card>
          </Box>
          <Card sx={{ p: 2 }}>
            <Typography variant="subtitle1" fontWeight={700}>
              {names[path]} · {rows.length} lessons
            </Typography>
            <Typography variant="body2" color="text.secondary" mb={2}>
              {
                {
                  deep: 'Start with ML, build your maths foundation, then work through advanced AI and capstones. Setup is in Everything.',
                  developer: 'Ten stages for full-stack developers. Each stage includes a Python lab and portfolio work.',
                  job: 'Original job track including environment setup.',
                  all: 'All course phases including setup and reference material.',
                }[path]
              }
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,minmax(0,1fr))', md: 'repeat(4,minmax(0,1fr))' }, gap: 1.5 }}>
              <TextField
                sx={{ gridColumn: 'span 2' }}
                size="small"
                label="Search lessons"
                value={draft ?? field('q')}
                onBlur={() => setDraft(undefined)}
                onChange={(e) => {
                  setDraft(e.target.value);
                  change('q', e.target.value);
                }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRounded />
                      </InputAdornment>
                    ),
                  },
                }}
              />
              <TextField select size="small" label="Phase" value={field('phase')} onChange={(e) => change('phase', e.target.value)}>
                <MenuItem value="">All phases</MenuItem>
                {phases
                  .filter((p) => scoped.some((l) => l.phaseId === p.id))
                  .map((p) => (
                    <MenuItem key={p.id} value={p.id}>
                      {p.title}
                    </MenuItem>
                  ))}
              </TextField>
              {select('status', 'Progress & practice', Object.keys(checks))}
              {select('kind', 'Lesson type', [...new Set(scoped.map((l) => l.kind))])}
              {select('length', 'Duration', ['≤ 30 min', '31–60 min', 'Over 60 min'])}
              {select('sort', 'Sort by', ['Shortest first', 'Lowest score', 'Title A–Z'])}
              <Button disabled={!filtered} onClick={clearFilters}>
                Clear filters
              </Button>
            </Box>
          </Card>
          {filtered ? (
            <Card>
              <List>{rows.map((l) => lessonRow(l, l.phaseTitle))}</List>
              {!rows.length && <Typography p={2}>No matches in {names[path]}. Clear filters or choose Everything.</Typography>}
            </Card>
          ) : path === 'developer' ? (
            <AiTrack projects={false} all={all} open={open} next={next?.id} />
          ) : (
            <Box key={path}>
              {[...groups].map(([title, items], i) => (
                <Accordion
                  key={title}
                  defaultExpanded={items.some((l) => l.id === next?.id)}
                  slotProps={{ transition: { unmountOnExit: true } }}
                >
                  <AccordionSummary expandIcon={<ExpandMoreRounded />}>
                    <Typography sx={{ flex: 1 }} fontWeight={600}>
                      {String(i + 1).padStart(2, '0')} · {title}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" mx={1}>
                      {items.filter((l) => l.done).length}/{items.length}
                    </Typography>
                  </AccordionSummary>
                  <AccordionDetails sx={{ p: 0 }}>
                    <List disablePadding>{items.map((l) => lessonRow(l))}</List>
                  </AccordionDetails>
                </Accordion>
              ))}
            </Box>
          )}
        </Stack>
      )}
      {topicDrawer}
    </Box>
  );
}
