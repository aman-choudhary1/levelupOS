import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Card, CardActionArea, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, LinearProgress, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import RocketLaunchRounded from '@mui/icons-material/RocketLaunchRounded';
import GitHub from '@mui/icons-material/GitHub';
import LanguageRounded from '@mui/icons-material/LanguageRounded';
import { useCreateProjectMutation, useProjectsQuery } from '../api/endpoints';
import { errorMessage } from '../api/base';
import { EmptyState, LoadingCards, PageHeader, QueryState, StatusChip, useToast } from '../components/ui';
import { fmtDate } from '../lib/format';

export function ProjectDialog({ open, onClose, initial, onSave, title }: { open: boolean; onClose: () => void; initial?: Record<string, unknown>; onSave: (b: Record<string, unknown>) => Promise<unknown>; title: string }) {
  const [f, setF] = useState({ title: '', description: '', status: 'ACTIVE', repoUrl: '', deploymentUrl: '', startDate: '', targetDate: '', techStack: '', ...(initial ?? {}) } as Record<string, string>);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" slotProps={{ transition: { onEnter: () => setF({ title: '', description: '', status: 'ACTIVE', repoUrl: '', deploymentUrl: '', startDate: '', targetDate: '', techStack: '', ...((initial as Record<string, string>) ?? {}) }) } }}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField autoFocus label="Project name" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <TextField label="Description" multiline minRows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="GitHub / repo URL" value={f.repoUrl} onChange={(e) => setF({ ...f, repoUrl: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Deployment URL" value={f.deploymentUrl} onChange={(e) => setF({ ...f, deploymentUrl: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField select label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                {['IDEA', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'].map((s) => (
                  <MenuItem key={s} value={s}>
                    {s.toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField type="date" label="Start" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField type="date" label="Deadline" value={f.targetDate} onChange={(e) => setF({ ...f, targetDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
          </Grid>
          <TextField label="Tech stack (comma separated)" value={f.techStack} onChange={(e) => setF({ ...f, techStack: e.target.value })} placeholder="React, Node.js, PostgreSQL" />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!f.title.trim() || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onSave({
                title: f.title,
                description: f.description || null,
                status: f.status,
                repoUrl: f.repoUrl,
                deploymentUrl: f.deploymentUrl,
                startDate: f.startDate || null,
                targetDate: f.targetDate || null,
                techStack: f.techStack.split(',').map((x) => x.trim()).filter(Boolean),
              });
              onClose();
            } catch (e) {
              toast(errorMessage(e), 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function ProjectsPage() {
  const [archived, setArchived] = useState(false);
  const q = useProjectsQuery({ includeArchived: archived });
  const [create] = useCreateProjectMutation();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  return (
    <Box>
      <PageHeader
        eyebrow="Build"
        title="Projects"
        subtitle="Personal projects with milestones, feature backlog, task boards, notes and links. Progress is derived from milestones."
        actions={
          <>
            <FormControlLabel control={<Switch size="small" checked={archived} onChange={(e) => setArchived(e.target.checked)} />} label="Archived" />
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen(true)}>
              New project
            </Button>
          </>
        }
      />
      <QueryState q={q} loading={<LoadingCards count={3} height={180} />} empty={<EmptyState icon={<RocketLaunchRounded />} title="No projects yet" description="Projects you ship are the strongest proof of skill. Start with one." action={<Button variant="contained" onClick={() => setOpen(true)}>Create project</Button>} />}>
        {(list) => (
          <Grid container spacing={2}>
            {list.map((p) => (
              <Grid key={p.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Card sx={{ height: '100%' }}>
                  <CardActionArea onClick={() => navigate(`/projects/${p.id}`)} sx={{ p: 2.5, height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <StatusChip value={p.status} />
                      <Stack direction="row" spacing={0.5}>
                        {p.repoUrl && <GitHub fontSize="small" color="action" />}
                        {p.deploymentUrl && <LanguageRounded fontSize="small" color="action" />}
                      </Stack>
                    </Stack>
                    <Typography variant="h3" sx={{ mt: 1 }}>
                      {p.title}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ flex: 1, mt: 0.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {p.description ?? 'No description'}
                    </Typography>
                    <Stack direction="row" spacing={0.5} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                      {p.techStack.slice(0, 5).map((t) => (
                        <Chip key={t} size="small" label={t} variant="outlined" sx={{ height: 22 }} />
                      ))}
                    </Stack>
                    <LinearProgress variant="determinate" value={p.progress} sx={{ mt: 2 }} aria-label={`${p.title} progress`} />
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
                      {Math.round(p.progress)}% · {p.milestonesDone}/{p.milestoneCount} milestones · {p.openTasks} open tasks{p.targetDate ? ` · due ${fmtDate(p.targetDate)}` : ''}
                    </Typography>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
      </QueryState>
      <ProjectDialog open={open} onClose={() => setOpen(false)} title="New project" onSave={(b) => create(b).unwrap().then((p) => navigate(`/projects/${p.id}`))} />
    </Box>
  );
}
