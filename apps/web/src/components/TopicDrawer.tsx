import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  FormControlLabel,
  Grid,
  IconButton,
  Link,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  MenuItem,
  Rating,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import CloseRounded from '@mui/icons-material/CloseRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import AddTaskRounded from '@mui/icons-material/AddTaskRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import NoteAddRounded from '@mui/icons-material/NoteAddRounded';
import QuizRounded from '@mui/icons-material/QuizRounded';
import ArchiveRounded from '@mui/icons-material/ArchiveRounded';
import SubdirectoryArrowRightRounded from '@mui/icons-material/SubdirectoryArrowRightRounded';
import {
  useCreateNoteMutation,
  useCreateResourceMutation,
  useCreateTestMutation,
  useCreateTopicMutation,
  useDeleteResourceMutation,
  useDeleteTopicMutation,
  useStartAttemptMutation,
  useStartSessionMutation,
  useTopicQuery,
  useUpdateResourceMutation,
  useUpdateTopicMutation,
  useVerifyTopicMutation,
} from '../api/endpoints';
import { MasteryChip } from './exam/Mastery';
import type { Resource, Topic } from '../api/types';
import { errorMessage, apiError } from '../api/base';
import { ErrorState, LoadingList, StatusChip, useConfirm, useToast } from './ui';
import { Markdown, MarkdownEditor } from './Markdown';
import { TaskDialog } from './TaskDialog';
import { fmtDate, minutesLabel } from '../lib/format';

const STATUSES = ['NOT_STARTED', 'LEARNING', 'COMPLETED', 'MASTERED'];

export function provenanceLabel(p: string | null | undefined) {
  if (!p) return null;
  if (p.startsWith('recommended')) return { label: 'Recommended addition', color: 'warning' as const, tip: 'Suggested supplement — not in your source syllabus and not officially verified' };
  if (p.startsWith('user-prepared')) return { label: 'From your syllabus', color: 'info' as const, tip: 'From the user-prepared syllabus PDF; official verification pending' };
  if (p === 'custom') return { label: 'Custom', color: 'default' as const, tip: 'Added by you' };
  return { label: p, color: 'default' as const, tip: p };
}

export function TopicDrawer({ topicId, onClose, allTopics }: { topicId: string | null; onClose: () => void; allTopics: Topic[] }) {
  const q = useTopicQuery(topicId ?? '', { skip: !topicId });
  const [update, u] = useUpdateTopicMutation();
  const [remove] = useDeleteTopicMutation();
  const [createTopic] = useCreateTopicMutation();
  const [createResource] = useCreateResourceMutation();
  const [updateResource] = useUpdateResourceMutation();
  const [deleteResource] = useDeleteResourceMutation();
  const [createNote] = useCreateNoteMutation();
  const [startSession] = useStartSessionMutation();
  const [verify] = useVerifyTopicMutation();
  const [createTest] = useCreateTestMutation();
  const [startAttempt] = useStartAttemptMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [notes, setNotes] = useState('');
  const [editNotes, setEditNotes] = useState(false);
  const [res, setRes] = useState({ title: '', url: '' });
  const [subtitle, setSubtitle] = useState('');
  const [taskOpen, setTaskOpen] = useState(false);
  const t = q.data as (Topic & Record<string, never> & {
    subject: { id: string; title: string; section: string | null; roadmap: { id: string; title: string; kind: string } };
    children: Topic[];
    resources: Resource[];
    notesLinked: { id: string; title: string }[];
    revisions: { id: string; dueDate: string; completedAt: string | null; intervalIndex: number; rating: string | null }[];
    prerequisites: { prerequisite: { id: string; title: string; status: string } }[];
    dependents: { topic: { id: string; title: string; status: string } }[];
    dsaProblems: { id: string; title: string; difficulty: string; status: string }[];
    _count: { questions: number };
    studyMinutes: number;
    parent: { id: string; title: string } | null;
  }) | undefined;

  useEffect(() => {
    setNotes(t?.notes ?? '');
    setEditNotes(false);
  }, [t?.id, t?.notes]);

  const patch = async (body: Record<string, unknown>, msg?: string) => {
    if (!t) return;
    try {
      await update({ id: t.id, ...body }).unwrap();
      if (msg) toast(msg);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const practice = async () => {
    if (!t) return;
    try {
      const test = await createTest({ type: 'TOPIC', topicIds: [t.id], count: Math.min(10, t._count.questions), durationMinutes: 15, includeDrafts: true, title: `Topic quiz — ${t.title}` }).unwrap();
      const a = await startAttempt(test.id).unwrap();
      navigate(`/exam/attempt/${a.id}`);
    } catch (e) {
      const err = apiError(e);
      toast(err?.code === 'INSUFFICIENT_QUESTIONS' ? 'No questions are tagged to this topic yet — add some in the question bank.' : errorMessage(e), 'error');
    }
  };

  const unmetPrereqs = t?.prerequisites.filter((p) => p.prerequisite.status !== 'COMPLETED' && p.prerequisite.status !== 'MASTERED') ?? [];
  const prov = provenanceLabel(t?.provenance);

  return (
    <Drawer anchor="right" open={Boolean(topicId)} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: '100%', sm: 560, lg: 720 }, p: 0 } } }}>
      {q.isLoading || !t ? (
        <Box sx={{ p: 3 }}>{q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <LoadingList rows={8} />}</Box>
      ) : (
        <Box sx={{ p: { xs: 2, sm: 3 }, overflowY: 'auto' }}>
          <Stack direction="row" alignItems="flex-start" spacing={1} sx={{ mb: 2 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary">
                {t.subject.roadmap.title} › {t.subject.title}
                {t.parent ? ` › ${t.parent.title}` : ''}
              </Typography>
              <TextField
                variant="standard"
                defaultValue={t.title}
                key={t.id + t.title}
                onBlur={(e) => e.target.value.trim() && e.target.value !== t.title && void patch({ title: e.target.value.trim() }, 'Renamed')}
                slotProps={{ input: { sx: { fontSize: 22, fontWeight: 700 } }, htmlInput: { 'aria-label': 'Topic title' } }}
              />
              <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                <StatusChip value={t.status} />
                {prov && <Chip size="small" color={prov.color} variant="outlined" label={prov.label} title={prov.tip} />}
                {t.studyMinutes > 0 && <Chip size="small" label={`${minutesLabel(t.studyMinutes)} studied`} />}
                {t._count.questions > 0 && <Chip size="small" label={`${t._count.questions} questions`} />}
              </Stack>
              <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap alignItems="center">
                <MasteryChip state={t.mastery} accuracy={t.masteryAccuracy} answered={t.masteryAnswered} size="medium" />
                {t.difficulty && <Chip size="small" variant="outlined" label={`${t.difficulty.toLowerCase()} difficulty`} />}
                {t.estimatedMinutes ? <Chip size="small" variant="outlined" label={`~${minutesLabel(t.estimatedMinutes)} to learn`} /> : null}
              </Stack>
              {t.depth && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                  <strong>Expected depth:</strong> {t.depth}
                </Typography>
              )}
              <FormControlLabel
                sx={{ mt: 0.5 }}
                control={<Switch size="small" checked={Boolean(t.officiallyVerified)} onChange={(e) => verify({ id: t.id, officiallyVerified: e.target.checked })} />}
                label={<Typography variant="caption">I checked this topic against the official syllabus</Typography>}
              />
            </Box>
            <IconButton aria-label="Close" onClick={onClose}>
              <CloseRounded />
            </IconButton>
          </Stack>

          {unmetPrereqs.length > 0 && (
            <Alert severity="info" sx={{ mb: 2 }}>
              Prerequisites not finished: {unmetPrereqs.map((p) => p.prerequisite.title).join(', ')}
            </Alert>
          )}

          <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
            <Button
              variant="contained"
              startIcon={<PlayArrowRounded />}
              onClick={() =>
                startSession({ kind: 'POMODORO', topicId: t.id, label: t.title, plannedMinutes: 25 })
                  .unwrap()
                  .then(() => navigate('/focus'))
                  .catch((e) => toast(errorMessage(e), 'error'))
              }
            >
              Focus on this
            </Button>
            <Button variant="outlined" startIcon={<AddTaskRounded />} onClick={() => setTaskOpen(true)}>
              Plan task
            </Button>
            {t._count.questions > 0 && (
              <Button variant="outlined" startIcon={<QuizRounded />} onClick={() => void practice()}>
                Practice quiz
              </Button>
            )}
          </Stack>

          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField select label="Status" value={t.status} onChange={(e) => void patch({ status: e.target.value }, e.target.value === 'COMPLETED' ? 'Completed — first review scheduled for tomorrow' : 'Status updated')} disabled={u.isLoading}>
                {STATUSES.map((s) => (
                  <MenuItem key={s} value={s}>
                    {s.replace('_', ' ').toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack>
                <Typography variant="caption" color="text.secondary">
                  Understanding (separate from completion)
                </Typography>
                <Rating value={t.confidence ?? 0} max={5} onChange={(_, v) => void patch({ confidence: v ?? 0 })} aria-label="Understanding" />
              </Stack>
            </Grid>
            <Grid size={{ xs: 6 }}>
              <TextField type="date" label="Target date" defaultValue={t.targetDate ?? ''} key={`td${t.targetDate}`} onBlur={(e) => e.target.value !== (t.targetDate ?? '') && void patch({ targetDate: e.target.value || null }, 'Target date saved')} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
            <Grid size={{ xs: 6 }}>
              <TextField type="number" label="Estimate (min)" defaultValue={t.estimatedMinutes ?? ''} key={`em${t.estimatedMinutes}`} onBlur={(e) => void patch({ estimatedMinutes: e.target.value ? Number(e.target.value) : null })} />
            </Grid>
          </Grid>

          {t.details && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="overline" color="text.secondary">
                Syllabus details
              </Typography>
              <Typography variant="body2">{t.details}</Typography>
            </Box>
          )}

          <Divider sx={{ my: 2 }} />
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h4">Notes</Typography>
            {!editNotes && (
              <Button size="small" onClick={() => setEditNotes(true)}>
                {t.notes ? 'Edit' : 'Write notes'}
              </Button>
            )}
          </Stack>
          {editNotes ? (
            <Box sx={{ mt: 1 }}>
              <MarkdownEditor value={notes} onChange={setNotes} minRows={8} />
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                <Button
                  variant="contained"
                  onClick={async () => {
                    await patch({ notes }, 'Notes saved');
                    setEditNotes(false);
                  }}
                >
                  Save notes
                </Button>
                <Button
                  onClick={() => {
                    setNotes(t.notes ?? '');
                    setEditNotes(false);
                  }}
                >
                  Cancel
                </Button>
              </Stack>
            </Box>
          ) : t.notes ? (
            <Markdown>{t.notes}</Markdown>
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              No notes yet. Markdown, code blocks and Mermaid diagrams are supported.
            </Typography>
          )}

          <Divider sx={{ my: 2 }} />
          <Typography variant="h4" sx={{ mb: 1 }}>
            Resources
          </Typography>
          <List dense disablePadding>
            {t.resources.map((r) => (
              <ListItem
                key={r.id}
                disableGutters
                secondaryAction={
                  <IconButton size="small" aria-label={`Remove ${r.title}`} onClick={() => deleteResource({ id: r.id })}>
                    <DeleteOutlineRounded fontSize="small" />
                  </IconButton>
                }
              >
                <Chip
                  size="small"
                  label={r.completed ? 'Done' : 'To do'}
                  color={r.completed ? 'success' : 'default'}
                  onClick={() => updateResource({ id: r.id, completed: !r.completed })}
                  sx={{ mr: 1 }}
                />
                <ListItemText
                  primary={
                    r.url ? (
                      <Link href={r.url} target="_blank" rel="noopener noreferrer">
                        {r.title} <OpenInNewRounded sx={{ fontSize: 12 }} />
                      </Link>
                    ) : (
                      r.title
                    )
                  }
                />
              </ListItem>
            ))}
          </List>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1 }}>
            <TextField label="Resource title" value={res.title} onChange={(e) => setRes({ ...res, title: e.target.value })} />
            <TextField label="URL" value={res.url} onChange={(e) => setRes({ ...res, url: e.target.value })} />
            <Button
              variant="outlined"
              disabled={!res.title.trim()}
              onClick={() =>
                createResource({ title: res.title, url: res.url, topicId: t.id, type: res.url.includes('youtu') ? 'VIDEO' : 'ARTICLE' })
                  .unwrap()
                  .then(() => setRes({ title: '', url: '' }))
                  .catch((e) => toast(errorMessage(e), 'error'))
              }
            >
              Add
            </Button>
          </Stack>

          <Divider sx={{ my: 2 }} />
          <Typography variant="h4" sx={{ mb: 1 }}>
            Prerequisites
          </Typography>
          <Autocomplete
            multiple
            options={allTopics.filter((x) => x.id !== t.id)}
            getOptionLabel={(o) => o.title}
            value={allTopics.filter((x) => t.prerequisites.some((p) => p.prerequisite.id === x.id))}
            onChange={(_, v) => void patch({ prerequisiteIds: v.map((x) => x.id) }, 'Prerequisites updated')}
            renderInput={(p) => <TextField {...p} label="Topics to learn first" />}
          />
          {t.dependents.length > 0 && (
            <Typography variant="caption" color="text.secondary">
              Unlocks: {t.dependents.map((d) => d.topic.title).join(', ')}
            </Typography>
          )}

          {!t.parentId && (
            <>
              <Divider sx={{ my: 2 }} />
              <Typography variant="h4" sx={{ mb: 1 }}>
                Subtopics
              </Typography>
              <List dense disablePadding>
                {t.children.map((c) => (
                  <ListItem key={c.id} disableGutters>
                    <SubdirectoryArrowRightRounded fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} />
                    <ListItemText primary={c.title} />
                    <StatusChip value={c.status} />
                  </ListItem>
                ))}
              </List>
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                <TextField label="New subtopic" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
                <Button
                  variant="outlined"
                  disabled={!subtitle.trim()}
                  onClick={() =>
                    createTopic({ subjectId: t.subjectId, title: subtitle, parentId: t.id })
                      .unwrap()
                      .then(() => setSubtitle(''))
                      .catch((e) => toast(errorMessage(e), 'error'))
                  }
                >
                  Add
                </Button>
              </Stack>
            </>
          )}

          <Divider sx={{ my: 2 }} />
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
            <Typography variant="h4">Linked notes</Typography>
            <Button
              size="small"
              startIcon={<NoteAddRounded />}
              onClick={() =>
                createNote({ title: `${t.title} — notes`, markdown: `# ${t.title}\n\n`, topicId: t.id })
                  .unwrap()
                  .then((n) => navigate(`/notes?open=${n.id}`))
              }
            >
              New note
            </Button>
          </Stack>
          <List dense disablePadding>
            {t.notesLinked.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                No knowledge-base notes linked.
              </Typography>
            )}
            {t.notesLinked.map((n) => (
              <ListItemButton key={n.id} onClick={() => navigate(`/notes?open=${n.id}`)}>
                <ListItemText primary={n.title} />
              </ListItemButton>
            ))}
          </List>

          {t.dsaProblems.length > 0 && (
            <>
              <Divider sx={{ my: 2 }} />
              <Typography variant="h4" sx={{ mb: 1 }}>
                Practice problems
              </Typography>
              <List dense disablePadding>
                {t.dsaProblems.map((p) => (
                  <ListItemButton key={p.id} onClick={() => navigate(`/dsa?open=${p.id}`)}>
                    <ListItemText primary={p.title} />
                    <StatusChip value={p.difficulty} sx={{ mr: 1 }} />
                    <StatusChip value={p.status} />
                  </ListItemButton>
                ))}
              </List>
            </>
          )}

          <Divider sx={{ my: 2 }} />
          <Typography variant="h4" sx={{ mb: 1 }}>
            Revision schedule
          </Typography>
          {t.revisions.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              Mark the topic completed to schedule reviews at 1, 3, 7, 15 and 30 days.
            </Typography>
          ) : (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {t.revisions.map((r) => (
                <Chip key={r.id} size="small" color={r.completedAt ? 'success' : 'default'} variant={r.completedAt ? 'filled' : 'outlined'} label={`${fmtDate(r.dueDate, true)}${r.rating ? ` · ${r.rating.toLowerCase()}` : ''}`} />
              ))}
            </Stack>
          )}

          <Divider sx={{ my: 2 }} />
          <Stack direction="row" spacing={1}>
            <Button
              color="warning"
              startIcon={<ArchiveRounded />}
              onClick={async () => {
                if (await confirm({ title: 'Archive topic?', description: 'Archived topics are hidden and excluded from progress. You can show archived items to restore.', confirmLabel: 'Archive' })) {
                  await remove({ id: t.id });
                  toast('Topic archived');
                  onClose();
                }
              }}
            >
              Archive
            </Button>
            <Button
              color="error"
              startIcon={<DeleteOutlineRounded />}
              onClick={async () => {
                if (await confirm({ title: 'Delete topic permanently?', description: 'Notes, revisions and subtopics of this topic will be removed.', danger: true, confirmLabel: 'Delete forever' })) {
                  await remove({ id: t.id, hard: true });
                  toast('Topic deleted');
                  onClose();
                }
              }}
            >
              Delete
            </Button>
          </Stack>
          <TaskDialog open={taskOpen} onClose={() => setTaskOpen(false)} defaults={{ topicId: t.id, category: 'STUDY' }} />
        </Box>
      )}
    </Drawer>
  );
}
