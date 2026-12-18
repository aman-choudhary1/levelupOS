import { useEffect, useRef, useState } from 'react';
import { Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { errorMessage } from '../api/base';
import { useCreateTaskMutation, useDeleteTaskMutation, useGoalsQuery, useJobsQuery, useProjectsQuery, useRoadmapsQuery, useUpdateTaskMutation } from '../api/endpoints';
import type { Task } from '../api/types';
import { parseQuickTask } from '../lib/quickParse';
import { todayIso } from '../lib/format';
import { useConfirm, useToast } from './ui';
import { TopicPicker } from './TopicPicker';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const CATEGORIES = ['STUDY', 'PRACTICE', 'CAREER', 'PROJECT', 'PERSONAL', 'HEALTH'];
const STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED'];

export interface TaskDefaults {
  dueDate?: string | null;
  plannedStart?: string | null;
  projectId?: string | null;
  jobId?: string | null;
  goalId?: string | null;
  topicId?: string | null;
  category?: string;
  status?: string;
}

function toLocalInput(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Create or edit a task. New tasks accept natural language ("tomorrow !high #study 30m"). */
export function TaskDialog({ open, onClose, task, defaults }: { open: boolean; onClose: () => void; task?: Task | null; defaults?: TaskDefaults }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [create, c] = useCreateTaskMutation();
  const [update, u] = useUpdateTaskMutation();
  const [remove] = useDeleteTaskMutation();
  const projects = useProjectsQuery(undefined, { skip: !open });
  const goals = useGoalsQuery(undefined, { skip: !open });
  const jobs = useJobsQuery(undefined, { skip: !open });
  useRoadmapsQuery(undefined, { skip: !open });
  const today = todayIso();
  const makeEmpty = () => ({
      title: '',
      description: '',
      status: defaults?.status ?? 'TODO',
      priority: 'MEDIUM',
      category: defaults?.category ?? 'PERSONAL',
      dueDate: defaults?.dueDate === undefined ? today : defaults.dueDate ?? '',
      plannedStart: toLocalInput(defaults?.plannedStart),
      estimatedMinutes: '',
      projectId: defaults?.projectId ?? '',
      goalId: defaults?.goalId ?? '',
      jobId: defaults?.jobId ?? '',
      topicId: defaults?.topicId ?? '',
    });
  const makeEmptyRef = useRef(makeEmpty);
  makeEmptyRef.current = makeEmpty;
  const [f, setF] = useState(makeEmpty);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!open) return;
    setTouched({});
    setF(
      task
        ? {
            title: task.title,
            description: task.description ?? '',
            status: task.status,
            priority: task.priority,
            category: task.category,
            dueDate: task.dueDate ?? '',
            plannedStart: toLocalInput(task.plannedStart),
            estimatedMinutes: task.estimatedMinutes ? String(task.estimatedMinutes) : '',
            projectId: task.projectId ?? '',
            goalId: task.goalId ?? '',
            jobId: task.jobId ?? '',
            topicId: task.topicId ?? '',
          }
        : makeEmptyRef.current(),
    );
  }, [open, task]);

  const parsed = !task ? parseQuickTask(f.title, today) : null;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF((p) => ({ ...p, [k]: e.target.value }));
    setTouched((t) => ({ ...t, [k]: true }));
  };

  const submit = async () => {
    const title = parsed ? parsed.title : f.title.trim();
    if (!title) return;
    const body = {
      title,
      description: f.description || null,
      status: f.status,
      priority: (!touched.priority && parsed?.priority) || f.priority,
      category: (!touched.category && parsed?.category) || f.category,
      dueDate: (!touched.dueDate && parsed?.dueDate) || f.dueDate || null,
      plannedStart: f.plannedStart ? new Date(f.plannedStart).toISOString() : null,
      estimatedMinutes: (!touched.estimatedMinutes && parsed?.estimatedMinutes) || (f.estimatedMinutes ? Number(f.estimatedMinutes) : null),
      projectId: f.projectId || null,
      goalId: f.goalId || null,
      jobId: f.jobId || null,
      topicId: f.topicId || null,
    };
    try {
      if (task) await update({ id: task.id, ...body }).unwrap();
      else await create(body).unwrap();
      toast(task ? 'Task updated' : 'Task added');
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="task-dialog-title">
      <DialogTitle id="task-dialog-title">{task ? 'Edit task' : 'New task'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            autoFocus
            required
            label="What needs doing?"
            value={f.title}
            onChange={set('title')}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), void submit())}
            helperText={!task ? 'Try: "Revise OS deadlocks tomorrow !high #study 45m"' : undefined}
          />
          {parsed && (parsed.dueDate || parsed.priority || parsed.category || parsed.estimatedMinutes) && (
            <Typography variant="caption" color="primary">
              Detected: {[parsed.dueDate && `due ${parsed.dueDate}`, parsed.priority && parsed.priority.toLowerCase(), parsed.category && `#${parsed.category.toLowerCase()}`, parsed.estimatedMinutes && `${parsed.estimatedMinutes} min`]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
          )}
          <Grid container spacing={2}>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField type="date" label="Due" value={(!touched.dueDate && parsed?.dueDate) || f.dueDate} onChange={set('dueDate')} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField select label="Priority" value={(!touched.priority && parsed?.priority) || f.priority} onChange={set('priority')}>
                {PRIORITIES.map((p) => (
                  <MenuItem key={p} value={p}>
                    {p.toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField select label="Category" value={(!touched.category && parsed?.category) || f.category} onChange={set('category')}>
                {CATEGORIES.map((p) => (
                  <MenuItem key={p} value={p}>
                    {p.toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField
                type="number"
                label="Estimate (min)"
                value={(!touched.estimatedMinutes && parsed?.estimatedMinutes) || f.estimatedMinutes}
                onChange={set('estimatedMinutes')}
                slotProps={{ htmlInput: { min: 0, max: 1440 } }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }}>
              <TextField type="datetime-local" label="Time block start" value={f.plannedStart} onChange={set('plannedStart')} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
            {task && (
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField select label="Status" value={f.status} onChange={set('status')}>
                  {STATUSES.map((p) => (
                    <MenuItem key={p} value={p}>
                      {p.replace('_', ' ').toLowerCase()}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            )}
          </Grid>
          <TopicPicker value={f.topicId || null} onChange={(id) => setF((p) => ({ ...p, topicId: id ?? '' }))} label="Linked learning topic (optional)" />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Autocomplete
                options={projects.data ?? []}
                getOptionLabel={(o) => o.title}
                value={projects.data?.find((p) => p.id === f.projectId) ?? null}
                onChange={(_, v) => setF((p) => ({ ...p, projectId: v?.id ?? '' }))}
                renderInput={(p) => <TextField {...p} label="Project" />}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Autocomplete
                options={goals.data ?? []}
                getOptionLabel={(o) => o.title}
                value={goals.data?.find((p) => p.id === f.goalId) ?? null}
                onChange={(_, v) => setF((p) => ({ ...p, goalId: v?.id ?? '' }))}
                renderInput={(p) => <TextField {...p} label="Goal" />}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Autocomplete
                options={jobs.data ?? []}
                getOptionLabel={(o) => `${o.company} — ${o.role}`}
                value={jobs.data?.find((p) => p.id === f.jobId) ?? null}
                onChange={(_, v) => setF((p) => ({ ...p, jobId: v?.id ?? '' }))}
                renderInput={(p) => <TextField {...p} label="Job" />}
              />
            </Grid>
          </Grid>
          <TextField label="Notes" multiline minRows={2} value={f.description} onChange={set('description')} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {task && (
          <Button
            color="error"
            sx={{ mr: 'auto' }}
            onClick={async () => {
              if (await confirm({ title: 'Delete this task?', description: task.recurringTemplateId ? 'This occurrence will be cancelled; the recurring rule stays.' : 'This cannot be undone.', danger: true, confirmLabel: 'Delete' })) {
                await remove({ id: task.id });
                toast('Task deleted');
                onClose();
              }
            }}
          >
            Delete
          </Button>
        )}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={() => void submit()} disabled={!f.title.trim() || c.isLoading || u.isLoading}>
          {task ? 'Save' : 'Add task'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
