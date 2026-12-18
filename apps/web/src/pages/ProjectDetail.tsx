import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Box, Button, Checkbox, Chip, Grid, IconButton, LinearProgress, Link, List, ListItem, ListItemButton, ListItemText, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import EditRounded from '@mui/icons-material/EditRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import GitHub from '@mui/icons-material/GitHub';
import LanguageRounded from '@mui/icons-material/LanguageRounded';
import NoteAddRounded from '@mui/icons-material/NoteAddRounded';
import {
  useCreateMilestoneMutation,
  useCreateNoteMutation,
  useCreateTaskMutation,
  useDeleteMilestoneMutation,
  useDeleteProjectMutation,
  useProjectQuery,
  useUpdateMilestoneMutation,
  useUpdateProjectMutation,
  useUpdateTaskMutation,
} from '../api/endpoints';
import type { Task, TaskStatus } from '../api/types';
import { ErrorState, LoadingList, PageHeader, PriorityChip, SectionCard, StatusChip, useConfirm, useToast } from '../components/ui';
import { Markdown, MarkdownEditor } from '../components/Markdown';
import { TaskDialog } from '../components/TaskDialog';
import { ProjectDialog } from './Projects';
import { fmtDate } from '../lib/format';

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: 'BACKLOG', label: 'Feature backlog' },
  { status: 'TODO', label: 'To do' },
  { status: 'IN_PROGRESS', label: 'In progress' },
  { status: 'DONE', label: 'Done' },
];

export default function ProjectDetailPage() {
  const { id = '' } = useParams();
  const q = useProjectQuery(id);
  const [updateProject] = useUpdateProjectMutation();
  const [removeProject] = useDeleteProjectMutation();
  const [createMs] = useCreateMilestoneMutation();
  const [updateMs] = useUpdateMilestoneMutation();
  const [deleteMs] = useDeleteMilestoneMutation();
  const [createTask] = useCreateTaskMutation();
  const [updateTask] = useUpdateTaskMutation();
  const [createNote] = useCreateNoteMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [edit, setEdit] = useState(false);
  const [ms, setMs] = useState({ title: '', dueDate: '' });
  const [quick, setQuick] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Task | null>(null);
  const [notes, setNotes] = useState('');
  const [editNotes, setEditNotes] = useState(false);
  const p = q.data;
  useEffect(() => setNotes(p?.notes ?? ''), [p?.notes]);
  if (q.isLoading) return <LoadingList rows={8} />;
  if (q.isError || !p) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const tasks = p.tasks ?? [];
  const move = (t: Task, dir: -1 | 1) => {
    const i = COLUMNS.findIndex((c) => c.status === t.status);
    const next = COLUMNS[i + dir];
    if (next) void updateTask({ id: t.id, status: next.status });
  };

  return (
    <Box>
      <PageHeader
        eyebrow="Project"
        title={p.title}
        subtitle={p.description ?? undefined}
        actions={
          <>
            {p.repoUrl && (
              <Button startIcon={<GitHub />} href={p.repoUrl} target="_blank" rel="noopener noreferrer">
                Repo
              </Button>
            )}
            {p.deploymentUrl && (
              <Button startIcon={<LanguageRounded />} href={p.deploymentUrl} target="_blank" rel="noopener noreferrer">
                Live
              </Button>
            )}
            <Button variant="outlined" startIcon={<EditRounded />} onClick={() => setEdit(true)}>
              Edit
            </Button>
          </>
        }
      />
      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <StatusChip value={p.status} />
          <Box sx={{ flex: 1 }}>
            <LinearProgress variant="determinate" value={p.progress} aria-label="Project progress" />
          </Box>
          <Typography sx={{ fontWeight: 700 }}>{Math.round(p.progress)}%</Typography>
          <Typography variant="body2" color="text.secondary">
            {p.startDate ? `${fmtDate(p.startDate)} → ` : ''}
            {p.targetDate ? fmtDate(p.targetDate) : 'no deadline'}
          </Typography>
        </Stack>
        {p.techStack.length > 0 && (
          <Stack direction="row" spacing={0.5} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
            {p.techStack.map((t) => (
              <Chip key={t} size="small" label={t} />
            ))}
          </Stack>
        )}
      </Paper>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <SectionCard title="Milestones" subtitle="Completion is derived from these">
            <List dense disablePadding>
              {(p.milestones ?? []).map((m) => (
                <ListItem
                  key={m.id}
                  disableGutters
                  secondaryAction={
                    <IconButton size="small" aria-label={`Delete ${m.title}`} onClick={async () => (await confirm({ title: 'Delete milestone?', danger: true, confirmLabel: 'Delete' })) && deleteMs({ id: m.id })}>
                      <DeleteOutlineRounded fontSize="small" />
                    </IconButton>
                  }
                >
                  <Checkbox edge="start" checked={m.status === 'DONE'} onChange={(e) => updateMs({ id: m.id, status: e.target.checked ? 'DONE' : 'OPEN' })} inputProps={{ 'aria-label': m.title }} />
                  <ListItemText primary={<span style={{ textDecoration: m.status === 'DONE' ? 'line-through' : 'none' }}>{m.title}</span>} secondary={m.dueDate ? `due ${fmtDate(m.dueDate)}` : undefined} />
                </ListItem>
              ))}
            </List>
            <Stack spacing={1} sx={{ mt: 1 }} component="form" onSubmit={(e) => e.preventDefault()}>
              <TextField placeholder="New milestone" value={ms.title} onChange={(e) => setMs({ ...ms, title: e.target.value })} slotProps={{ htmlInput: { 'aria-label': 'New milestone' } }} />
              <Stack direction="row" spacing={1}>
                <TextField type="date" value={ms.dueDate} onChange={(e) => setMs({ ...ms, dueDate: e.target.value })} slotProps={{ htmlInput: { 'aria-label': 'Milestone due date' } }} />
                <Button type="submit" variant="outlined" disabled={!ms.title.trim()} onClick={() => createMs({ projectId: p.id, title: ms.title, dueDate: ms.dueDate || null }).then(() => setMs({ title: '', dueDate: '' }))}>
                  Add
                </Button>
              </Stack>
            </Stack>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 8 }}>
          <SectionCard title="Task board">
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' } }}>
              {COLUMNS.map((c, ci) => (
                <Paper key={c.status} sx={{ p: 1.25, bgcolor: 'action.hover' }}>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    {c.label} · {tasks.filter((t) => t.status === c.status).length}
                  </Typography>
                  <Stack spacing={1}>
                    {tasks
                      .filter((t) => t.status === c.status)
                      .map((t) => (
                        <Paper key={t.id} sx={{ p: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600, cursor: 'pointer' }} onClick={() => setEditing(t)}>
                            {t.title}
                          </Typography>
                          <Stack direction="row" alignItems="center" justifyContent="space-between">
                            <PriorityChip value={t.priority} />
                            <Box>
                              <Tooltip title="Move left">
                                <span>
                                  <IconButton size="small" disabled={ci === 0} onClick={() => move(t, -1)} aria-label="Move left">
                                    <ChevronLeftRounded fontSize="small" />
                                  </IconButton>
                                </span>
                              </Tooltip>
                              <Tooltip title="Move right">
                                <span>
                                  <IconButton size="small" disabled={ci === COLUMNS.length - 1} onClick={() => move(t, 1)} aria-label="Move right">
                                    <ChevronRightRounded fontSize="small" />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            </Box>
                          </Stack>
                        </Paper>
                      ))}
                    <Box component="form" onSubmit={(e) => e.preventDefault()} sx={{ display: 'flex', gap: 0.5 }}>
                      <TextField size="small" placeholder="Add…" value={quick[c.status] ?? ''} onChange={(e) => setQuick({ ...quick, [c.status]: e.target.value })} slotProps={{ htmlInput: { 'aria-label': `Add to ${c.label}` } }} />
                      <IconButton
                        type="submit"
                        aria-label={`Add task to ${c.label}`}
                        disabled={!quick[c.status]?.trim()}
                        onClick={() =>
                          createTask({ title: quick[c.status], projectId: p.id, status: c.status, category: 'PROJECT', dueDate: null })
                            .unwrap()
                            .then(() => setQuick({ ...quick, [c.status]: '' }))
                        }
                      >
                        <AddRounded />
                      </IconButton>
                    </Box>
                  </Stack>
                </Paper>
              ))}
            </Box>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 8 }}>
          <SectionCard title="Project notes" action={!editNotes && <Button size="small" onClick={() => setEditNotes(true)}>{p.notes ? 'Edit' : 'Write'}</Button>}>
            {editNotes ? (
              <>
                <MarkdownEditor value={notes} onChange={setNotes} minRows={8} />
                <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                  <Button variant="contained" onClick={() => updateProject({ id: p.id, notes }).then(() => (setEditNotes(false), toast('Notes saved')))}>
                    Save
                  </Button>
                  <Button onClick={() => (setNotes(p.notes ?? ''), setEditNotes(false))}>Cancel</Button>
                </Stack>
              </>
            ) : p.notes ? (
              <Markdown>{p.notes}</Markdown>
            ) : (
              <Typography variant="body2" color="text.secondary">
                Architecture decisions, setup steps, ideas — Markdown and Mermaid supported.
              </Typography>
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <SectionCard
            title="Knowledge notes"
            action={
              <Button size="small" startIcon={<NoteAddRounded />} onClick={() => createNote({ title: `${p.title} — note`, projectId: p.id, markdown: '' }).unwrap().then((n) => navigate(`/notes?open=${n.id}`))}>
                New
              </Button>
            }
          >
            <List dense disablePadding>
              {(p.notesLinked ?? []).length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  No linked notes.
                </Typography>
              )}
              {(p.notesLinked ?? []).map((n) => (
                <ListItemButton key={n.id} onClick={() => navigate(`/notes?open=${n.id}`)}>
                  <ListItemText primary={n.title} secondary={fmtDate(n.updatedAt)} />
                </ListItemButton>
              ))}
            </List>
            <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
              <Button
                color="error"
                size="small"
                onClick={async () => {
                  if (await confirm({ title: `Delete project "${p.title}"?`, description: 'Milestones and project tasks are deleted permanently. Linked notes are kept.', danger: true, confirmLabel: 'Delete', typeToConfirm: 'DELETE' })) {
                    await removeProject({ id: p.id, hard: true });
                    navigate('/projects');
                  }
                }}
              >
                Delete project
              </Button>
              {p.repoUrl && (
                <Link href={p.repoUrl} target="_blank" rel="noopener noreferrer" sx={{ alignSelf: 'center', fontSize: 13 }}>
                  {p.repoUrl.replace(/^https?:\/\//, '')}
                </Link>
              )}
            </Stack>
          </SectionCard>
        </Grid>
      </Grid>
      <ProjectDialog
        open={edit}
        onClose={() => setEdit(false)}
        title="Edit project"
        initial={{ title: p.title, description: p.description ?? '', status: p.status, repoUrl: p.repoUrl ?? '', deploymentUrl: p.deploymentUrl ?? '', startDate: p.startDate ?? '', targetDate: p.targetDate ?? '', techStack: p.techStack.join(', ') }}
        onSave={(b) => updateProject({ id: p.id, ...b }).unwrap().then(() => toast('Project updated'))}
      />
      <TaskDialog open={Boolean(editing)} task={editing} onClose={() => setEditing(null)} />
    </Box>
  );
}
