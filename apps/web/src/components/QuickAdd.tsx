import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, Stack, TextField } from '@mui/material';
import { errorMessage } from '../api/base';
import { useCreateDsaProblemMutation, useCreateJobMutation, useCreateNoteMutation, useManualSessionMutation } from '../api/endpoints';
import { openQuickAdd, useAppDispatch, useAppSelector } from '../store';
import { TaskDialog } from './TaskDialog';
import { TopicPicker } from './TopicPicker';
import { useToast } from './ui';

/** Global quick capture: task, note, job, DSA problem or a manual study log. */
export function QuickAdd() {
  const kind = useAppSelector((s) => s.ui.quickAdd);
  const dispatch = useAppDispatch();
  const close = () => dispatch(openQuickAdd(null));
  if (kind === 'task') return <TaskDialog open onClose={close} />;
  if (kind === 'note' || kind === 'job' || kind === 'problem' || kind === 'session') return <SimpleQuickAdd kind={kind} onClose={close} />;
  return null;
}

function SimpleQuickAdd({ kind, onClose }: { kind: 'note' | 'job' | 'problem' | 'session'; onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [f, setF] = useState<Record<string, string>>({});
  const [topicId, setTopicId] = useState<string | null>(null);
  const [note, n] = useCreateNoteMutation();
  const [job, j] = useCreateJobMutation();
  const [problem, p] = useCreateDsaProblemMutation();
  const [session, s] = useManualSessionMutation();
  useEffect(() => setF(kind === 'session' ? { minutes: '30', category: 'STUDY' } : kind === 'problem' ? { difficulty: 'MEDIUM' } : kind === 'job' ? { status: 'SAVED' } : {}), [kind]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const busy = n.isLoading || j.isLoading || p.isLoading || s.isLoading;

  const submit = async () => {
    try {
      if (kind === 'note') {
        const r = await note({ title: f.title, markdown: f.markdown ?? '', topicId }).unwrap();
        toast('Note saved', 'success', { label: 'Open', onClick: () => navigate(`/notes?open=${r.id}`) });
      } else if (kind === 'job') {
        const r = await job({ company: f.company, role: f.role, url: f.url ?? '', status: f.status }).unwrap();
        toast('Application added', 'success', { label: 'Open', onClick: () => navigate(`/jobs?open=${r.id}`) });
      } else if (kind === 'problem') {
        const r = await problem({ title: f.title, url: f.url ?? '', difficulty: f.difficulty, patterns: (f.patterns ?? '').split(',').map((x) => x.trim()).filter(Boolean) }).unwrap();
        toast('Problem added', 'success', { label: 'Open', onClick: () => navigate(`/dsa?open=${r.id}`) });
      } else {
        const minutes = Number(f.minutes);
        const startedAt = f.startedAt ? new Date(f.startedAt) : new Date(Date.now() - minutes * 60_000);
        await session({ minutes, startedAt: startedAt.toISOString(), label: f.label || null, category: f.category, topicId }).unwrap();
        toast(`Logged ${minutes} minutes`);
      }
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const valid =
    kind === 'note' ? Boolean(f.title?.trim()) : kind === 'job' ? Boolean(f.company?.trim() && f.role?.trim()) : kind === 'problem' ? Boolean(f.title?.trim()) : Number(f.minutes) > 0;
  const titles = { note: 'Quick note', job: 'Add job application', problem: 'Add DSA problem', session: 'Log study time' };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{titles[kind]}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }} component="form" onSubmit={(e) => (e.preventDefault(), valid && void submit())}>
          {kind === 'note' && (
            <>
              <TextField autoFocus required label="Title" value={f.title ?? ''} onChange={set('title')} />
              <TextField label="Markdown" multiline minRows={5} value={f.markdown ?? ''} onChange={set('markdown')} />
              <TopicPicker value={topicId} onChange={setTopicId} label="Link to topic (optional)" />
            </>
          )}
          {kind === 'job' && (
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField autoFocus required label="Company" value={f.company ?? ''} onChange={set('company')} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField required label="Role" value={f.role ?? ''} onChange={set('role')} />
              </Grid>
              <Grid size={{ xs: 12, sm: 8 }}>
                <TextField label="Job URL" value={f.url ?? ''} onChange={set('url')} placeholder="https://" />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField select label="Stage" value={f.status ?? 'SAVED'} onChange={set('status')}>
                  {['SAVED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'].map((x) => (
                    <MenuItem key={x} value={x}>
                      {x.toLowerCase()}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            </Grid>
          )}
          {kind === 'problem' && (
            <>
              <TextField autoFocus required label="Problem title" value={f.title ?? ''} onChange={set('title')} />
              <TextField label="URL (LeetCode, GFG, Codeforces…)" value={f.url ?? ''} onChange={set('url')} />
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField select label="Difficulty" value={f.difficulty ?? 'MEDIUM'} onChange={set('difficulty')}>
                    {['EASY', 'MEDIUM', 'HARD'].map((x) => (
                      <MenuItem key={x} value={x}>
                        {x.toLowerCase()}
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, sm: 8 }}>
                  <TextField label="Patterns (comma separated)" value={f.patterns ?? ''} onChange={set('patterns')} placeholder="Sliding window, Hashing" />
                </Grid>
              </Grid>
            </>
          )}
          {kind === 'session' && (
            <>
              <Grid container spacing={2}>
                <Grid size={{ xs: 6 }}>
                  <TextField autoFocus type="number" label="Minutes" value={f.minutes ?? ''} onChange={set('minutes')} slotProps={{ htmlInput: { min: 1, max: 960 } }} />
                </Grid>
                <Grid size={{ xs: 6 }}>
                  <TextField select label="Category" value={f.category ?? 'STUDY'} onChange={set('category')}>
                    {['STUDY', 'PRACTICE', 'CAREER', 'PROJECT', 'PERSONAL', 'HEALTH'].map((x) => (
                      <MenuItem key={x} value={x}>
                        {x.toLowerCase()}
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>
              </Grid>
              <TextField type="datetime-local" label="Started at (default: ended just now)" value={f.startedAt ?? ''} onChange={set('startedAt')} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="What did you work on?" value={f.label ?? ''} onChange={set('label')} />
              <TopicPicker value={topicId} onChange={setTopicId} label="Topic (optional)" />
            </>
          )}
          <button type="submit" hidden />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!valid || busy} onClick={() => void submit()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
