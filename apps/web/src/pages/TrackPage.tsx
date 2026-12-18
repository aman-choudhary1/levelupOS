import { useSearchParams, useNavigate } from 'react-router-dom';
import { Box, Button, Card, CardActionArea, Chip, Grid, Link, List, ListItem, ListItemText, Stack, Tab, Tabs, Typography } from '@mui/material';
import NoteAddRounded from '@mui/icons-material/NoteAddRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import RocketLaunchRounded from '@mui/icons-material/RocketLaunchRounded';
import { useCreateNoteMutation, useCreateProjectMutation, useNotesQuery, useProjectsQuery, useResourcesQuery } from '../api/endpoints';
import { EmptyState, ErrorState, LoadingList, PageHeader, QueryState, SectionCard, useToast } from '../components/ui';
import { RoadmapWorkspace } from '../components/RoadmapWorkspace';
import { RoadmapHeader } from '../components/RoadmapHeader';
import { ChecklistPanel } from '../components/ChecklistPanel';
import { PlaylistsPanel } from '../components/PlaylistsPanel';
import { useRoadmapByKind } from '../lib/useQueries';
import { fmtDate } from '../lib/format';

const CONFIG = {
  SYSTEM_DESIGN: {
    eyebrow: 'Architecture',
    title: 'System Design',
    subtitle: 'Fundamentals → data → distributed systems → advanced architecture, LLD and case studies. Write HLD/LLD notes with Mermaid diagrams; understanding and revision are tracked separately.',
    category: 'system-design',
    noteTemplate: (topic: string) =>
      `# ${topic}\n\n## Requirements\n- Functional:\n- Non-functional:\n\n## Estimates\n- QPS:\n- Storage:\n\n## High-level design\n\n\`\`\`mermaid\nflowchart LR\n  Client --> LB[Load balancer] --> API[Service]\n  API --> Cache[(Cache)]\n  API --> DB[(Database)]\n  API --> Q[[Queue]] --> Worker\n\`\`\`\n\n## Data model\n\n## Deep dive\n\n## Trade-offs & bottlenecks\n`,
  },
  AI: {
    eyebrow: 'AI engineering',
    title: 'AI Engineering',
    subtitle: 'Python & maths → ML → deep learning → NLP & transformers → GenAI, LLMs, prompt engineering, RAG, vector databases, agents, MCP and production AI. Track experiments and projects alongside topics.',
    category: 'ai',
    noteTemplate: (topic: string) => `# Experiment: ${topic}\n\n## Hypothesis\n\n## Setup\n- Dataset:\n- Model:\n- Metrics:\n\n## Results\n\n## Evaluation notes\n\n## Next steps\n`,
  },
} as const;

export default function TrackPage({ kind }: { kind: 'SYSTEM_DESIGN' | 'AI' }) {
  const cfg = CONFIG[kind];
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'roadmap';
  const { detail, list, id } = useRoadmapByKind(kind);
  const notes = useNotesQuery({ category: cfg.category });
  const resources = useResourcesQuery(id ? { roadmapId: id } : undefined, { skip: !id });
  const projects = useProjectsQuery(undefined, { skip: kind !== 'AI' });
  const [createNote] = useCreateNoteMutation();
  const [createProject] = useCreateProjectMutation();
  const navigate = useNavigate();
  const toast = useToast();

  if (list.isLoading || detail.isLoading) return <LoadingList rows={8} />;
  if (list.isError) return <ErrorState error={list.error} onRetry={list.refetch} />;
  if (!id || !detail.data)
    return (
      <Box>
        <PageHeader eyebrow={cfg.eyebrow} title={cfg.title} subtitle={cfg.subtitle} />
        <EmptyState title="Roadmap not imported yet" description="Run `npm run db:seed` (or Settings → Data → Re-import starter content) to load the provided roadmap." />
      </Box>
    );

  const tabs = kind === 'SYSTEM_DESIGN' ? ['roadmap', 'playlists', 'notes', 'interview', 'resources'] : ['roadmap', 'playlists', 'experiments', 'projects', 'resources'];
  const labels: Record<string, string> = { roadmap: 'Roadmap', playlists: 'YouTube playlists', notes: 'HLD / LLD notes & diagrams', interview: 'Interview prep', resources: 'Resources', experiments: 'Experiments & notes', projects: 'Projects' };

  return (
    <Box>
      <PageHeader eyebrow={cfg.eyebrow} title={detail.data.title} subtitle={cfg.subtitle} />
      <RoadmapHeader rm={detail.data} />
      <Tabs value={tab} onChange={(_, v) => setParams({ tab: v })} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
        {tabs.map((t) => (
          <Tab key={t} value={t} label={labels[t]} />
        ))}
      </Tabs>
      {tab === 'roadmap' && <RoadmapWorkspace roadmapId={id} />}
      {tab === 'playlists' && <PlaylistsPanel roadmapId={id} compactHeader />}
      {(tab === 'notes' || tab === 'experiments') && (
        <SectionCard
          title={tab === 'notes' ? 'Design notes' : 'Experiments & evaluation notes'}
          action={
            <Button
              startIcon={<NoteAddRounded />}
              variant="contained"
              size="small"
              onClick={() =>
                createNote({ title: tab === 'notes' ? 'New design: ' : 'Experiment: ', markdown: cfg.noteTemplate(tab === 'notes' ? 'System name' : 'name'), category: cfg.category, tags: [cfg.category] })
                  .unwrap()
                  .then((n) => navigate(`/notes?open=${n.id}`))
              }
            >
              {tab === 'notes' ? 'New design doc' : 'New experiment'}
            </Button>
          }
        >
          <QueryState q={notes} empty={<EmptyState compact title="No notes yet" description="Templates include requirements, estimates, a Mermaid architecture diagram and trade-offs." />}>
            {(list) => (
              <List disablePadding>
                {list.map((n) => (
                  <ListItem key={n.id} divider component="div" sx={{ cursor: 'pointer' }} onClick={() => navigate(`/notes?open=${n.id}`)}>
                    <ListItemText primary={n.title} secondary={`${n.topic ? `${n.topic.title} · ` : ''}updated ${fmtDate(n.updatedAt)}`} />
                  </ListItem>
                ))}
              </List>
            )}
          </QueryState>
        </SectionCard>
      )}
      {tab === 'interview' && <ChecklistPanel scope="system-design-interview" createTitle="System design interview framework" />}
      {tab === 'projects' && (
        <SectionCard
          title="AI projects"
          action={
            <Button
              size="small"
              variant="contained"
              startIcon={<RocketLaunchRounded />}
              onClick={() =>
                createProject({ title: 'New AI project', techStack: ['Python', 'LLM'], description: 'Problem, data, model, evaluation, deployment.' })
                  .unwrap()
                  .then((p) => navigate(`/projects/${p.id}`))
                  .catch(() => toast('Could not create project', 'error'))
              }
            >
              New project
            </Button>
          }
        >
          <QueryState q={projects} empty={<EmptyState compact title="No projects yet" description="Ship a RAG chatbot, an agent with tools, or a fine-tuned classifier — then track milestones here." />}>
            {(list) => (
              <Grid container spacing={2}>
                {list.map((p) => (
                  <Grid key={p.id} size={{ xs: 12, sm: 6 }}>
                    <Card>
                      <CardActionArea sx={{ p: 2 }} onClick={() => navigate(`/projects/${p.id}`)}>
                        <Typography sx={{ fontWeight: 700 }}>{p.title}</Typography>
                        <Stack direction="row" spacing={0.5} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                          {p.techStack.map((t) => (
                            <Chip key={t} size="small" label={t} />
                          ))}
                        </Stack>
                        <Typography variant="caption" color="text.secondary">
                          {Math.round(p.progress)}% complete
                        </Typography>
                      </CardActionArea>
                    </Card>
                  </Grid>
                ))}
              </Grid>
            )}
          </QueryState>
        </SectionCard>
      )}
      {tab === 'resources' && (
        <SectionCard title="Resources" subtitle="Roadmap-level and topic-level links">
          <QueryState q={resources} empty={<EmptyState compact title="No resources yet" description="Add resources inside any topic drawer." />}>
            {(list) => (
              <List disablePadding>
                {list.map((r) => (
                  <ListItem key={r.id} divider>
                    <ListItemText
                      primary={
                        r.url ? (
                          <Link href={r.url} target="_blank" rel="noopener noreferrer">
                            {r.title} <OpenInNewRounded sx={{ fontSize: 13 }} />
                          </Link>
                        ) : (
                          r.title
                        )
                      }
                      secondary={r.topic?.title ?? r.category}
                    />
                    <Chip size="small" label={r.type.toLowerCase()} />
                  </ListItem>
                ))}
              </List>
            )}
          </QueryState>
        </SectionCard>
      )}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
        Tip: open any topic to write notes, link resources, set prerequisites and start a focused session on it.
      </Typography>
    </Box>
  );
}
