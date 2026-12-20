import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { developerPath } from '@levelup/shared';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Card,
  Chip,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { CourseLesson } from '../api/types';
import { useProjectsQuery } from '../api/endpoints';
import { LaunchProject } from './AiReader';

export function AiTrack({
  all,
  open,
  projects,
  next,
}: {
  all: CourseLesson[];
  open: (lesson: CourseLesson) => void;
  projects: boolean;
  next?: string;
}) {
  const [params, setParams] = useSearchParams();
  // Keep typing synchronous while React Router updates the search parameters.
  const [draft, setDraft] = useState<string>();
  const filter = params.get('project') ?? '';
  const active = params.has('linked');
  const picks = params.has('picks');
  const todo = params.has('todo');
  const change = (k: string, v: string) => {
    const t = new URLSearchParams(params);
    if (v) t.set(k, v);
    else t.delete(k);
    setParams(t, { replace: true });
  };
  const portfolios = useProjectsQuery({ includeArchived: true }, { skip: !projects });
  const index = new Map(all.map((l) => [l.key, l]));
  const capstones = all.filter((l) => l.kind === 'Capstone');
  const featured = developerPath.flatMap((u) => u.lessons).filter((k) => k.startsWith('19/'));
  const catalog = [...capstones]
    .sort((a, b) => Number(featured.includes(b.key)) - Number(featured.includes(a.key)))
    .filter(
      (l) =>
        l.title.toLowerCase().includes(filter.toLowerCase()) &&
        (!active || l.evidence.projectId) &&
        (!picks || featured.includes(l.key)) &&
        (!todo || !l.done),
    );
  if (projects)
    return (
      <Stack gap={2}>
        <Typography variant="h5">Project studio</Typography>
        <Typography>
          {capstones.length} capstones · {capstones.filter((l) => l.evidence.projectId).length} linked to Projects. Read the brief, then create a
          project to track delivery separately from reading.
        </Typography>
        <Stack direction="row" gap={1}>
          <TextField
            fullWidth
            label="Search projects"
            value={draft ?? filter}
            onBlur={() => setDraft(undefined)}
            onChange={(e) => {
              setDraft(e.target.value);
              change('project', e.target.value);
            }}
          />
          <Button onClick={() => change('linked', active ? '' : '1')} variant={active ? 'contained' : 'outlined'}>
            Linked
          </Button>
        </Stack>
        <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
          <Chip label="Full-stack picks" color={picks ? 'primary' : 'default'} onClick={() => change('picks', picks ? '' : '1')} />
          <Chip label="Unfinished" color={todo ? 'primary' : 'default'} onClick={() => change('todo', todo ? '' : '1')} />
          <Button
            onClick={() => {
              setParams({ view: 'projects' });
              setDraft(undefined);
            }}
          >
            Reset · {catalog.length} {catalog.length === 1 ? 'result' : 'results'}
          </Button>
        </Stack>
        {!catalog.length && <Typography>No matches. Try a different search or turn off Linked.</Typography>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
          {catalog.map((l) => (
            <Card key={l.id} sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Typography variant="overline" color="primary">
                {featured.includes(l.key) ? 'Full-stack pick' : 'Capstone'} · {l.minutes} min study
              </Typography>
              <Typography variant="h6" sx={{ flex: 1 }}>
                {l.title}
              </Typography>
              {l.evidence.projectId &&
                portfolios.data
                  ?.filter((p) => p.id === l.evidence.projectId)
                  .map((p) => (
                    <Box key={p.id}>
                      <Typography variant="caption">
                        {p.status} · {p.milestonesDone}/{p.milestoneCount} milestones
                      </Typography>
                      <LinearProgress variant="determinate" value={p.progress} />
                    </Box>
                  ))}
              <Button onClick={() => open(l)}>{l.done ? 'Revisit brief' : 'Read project brief'}</Button>
              <LaunchProject lesson={l} brief={l.title + '\n' + l.url} />
            </Card>
          ))}
        </Box>
      </Stack>
    );
  return (
    <Stack gap={1}>
      <Typography variant="h5">From full-stack to AI engineering</Typography>
      <Typography color="text.secondary" mb={1}>
        Start with machine learning. Each stage ends in a build, a coding exercise and an interview question. Open the full catalog for maths or
        Python refreshers.
      </Typography>
      {developerPath.map((unit, i) => {
        const lessons = unit.lessons.flatMap((k) => index.get(k) ?? []);
        const done = lessons.filter((l) => l.done).length;
        const last = lessons.at(-1);
        const lab = lessons.some((l) => l.evidence.lab);
        const passed = lessons.filter((l) => (l.evidence.score ?? 0) >= 80).length;
        return (
          <Accordion key={unit.name} defaultExpanded={lessons.some((l) => l.id === next)} disableGutters>
            <AccordionSummary expandIcon={<span>⌄</span>}>
              <Box width="100%" mr={2}>
                <Typography fontWeight={700}>
                  {String(i + 1).padStart(2, '0')} · {unit.name}
                </Typography>
                <Typography variant="caption">
                  {done}/{lessons.length} lessons · {passed} quizzes ≥ 80% · {lab ? 'Lab passed' : 'Lab pending'}
                </Typography>
                <LinearProgress
                  sx={{ mt: 1, height: 5, borderRadius: 1 }}
                  variant="determinate"
                  value={lessons.length ? (100 * done) / lessons.length : 0}
                />
              </Box>
            </AccordionSummary>
            <AccordionDetails>
              <Typography color="text.secondary" mb={1}>
                {unit.intro}
              </Typography>
              {lessons.map((l, j) => (
                <Stack key={l.id} direction="row" alignItems="center" gap={1} sx={{ py: 0.75, borderBottom: 1, borderColor: 'divider' }}>
                  <Typography variant="caption">{l.done ? '✓' : j + 1}</Typography>
                  <Button sx={{ flex: 1, justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => open(l)}>
                    {l.title}
                  </Button>
                  {l.id === next && <Chip size="small" label="Next" color="primary" />}
                  <Typography variant="caption">{l.evidence.score === undefined ? l.minutes + 'm' : l.evidence.score + '%'}</Typography>
                </Stack>
              ))}
              <Stack mt={2} spacing={1}>
                <Typography fontWeight={700}>Ship this stage</Typography>
                <Typography>{unit.build}</Typography>
                {last && (
                  <LaunchProject lesson={last} title={last.kind === 'Capstone' ? last.title : unit.name} brief={unit.build + '\n' + last.url} />
                )}
              </Stack>
            </AccordionDetails>
          </Accordion>
        );
      })}
    </Stack>
  );
}
