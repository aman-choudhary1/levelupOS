import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Card, CardActionArea, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, LinearProgress, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import RouteRounded from '@mui/icons-material/RouteRounded';
import { ROADMAP_KIND_LABEL } from '@levelup/shared';
import { useCreateRoadmapMutation, useRoadmapsQuery, useUpdateRoadmapMutation } from '../api/endpoints';
import { EmptyState, PageHeader, QueryState, LoadingCards, useToast } from '../components/ui';
import { errorMessage } from '../api/base';
import { fmtDate } from '../lib/format';

const ROUTE: Record<string, string> = { EXAM: '/exam', DSA: '/dsa?tab=roadmap', SYSTEM_DESIGN: '/system-design', AI: '/ai-learning' };

export default function LearnPage() {
  const [archived, setArchived] = useState(false);
  const q = useRoadmapsQuery({ includeArchived: archived });
  const [create, c] = useCreateRoadmapMutation();
  const [update] = useUpdateRoadmapMutation();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', description: '', kind: 'CUSTOM', startDate: '', targetDate: '', color: '#6366F1' });

  return (
    <Box>
      <PageHeader
        eyebrow="Universal learning engine"
        title="Roadmaps"
        subtitle="Every roadmap is fully editable: subjects/modules, topics, subtopics, prerequisites, resources, notes, target dates and spaced repetition."
        actions={
          <>
            <FormControlLabel control={<Switch size="small" checked={archived} onChange={(e) => setArchived(e.target.checked)} />} label="Archived" />
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen(true)}>
              New roadmap
            </Button>
          </>
        }
      />
      <QueryState q={q} loading={<LoadingCards count={4} height={160} />} empty={<EmptyState icon={<RouteRounded />} title="No roadmaps" description="Create a custom roadmap for anything you want to learn." action={<Button variant="contained" onClick={() => setOpen(true)}>Create roadmap</Button>} />}>
        {(list) => (
          <Grid container spacing={2}>
            {list.map((r) => (
              <Grid key={r.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Card sx={{ height: '100%', borderTop: 3, borderTopColor: r.color ?? 'primary.main', opacity: r.status === 'ARCHIVED' ? 0.6 : 1 }}>
                  <CardActionArea onClick={() => navigate(ROUTE[r.kind] ?? `/learn/${r.id}`)} sx={{ p: 2.5, height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
                    <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
                      <Chip size="small" label={ROADMAP_KIND_LABEL[r.kind]} />
                      {r.status !== 'ACTIVE' && <Chip size="small" variant="outlined" label={r.status.toLowerCase()} />}
                    </Stack>
                    <Typography variant="h3">{r.title}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, flex: 1 }}>
                      {r.subjectCount} subjects · {r.progress.total} topics{r.targetDate ? ` · target ${fmtDate(r.targetDate)}` : ''}
                    </Typography>
                    <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: 2 }}>
                      <LinearProgress variant="determinate" value={r.progress.percent} sx={{ flex: 1 }} aria-label={`${r.title} progress`} />
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {Math.round(r.progress.percent)}%
                      </Typography>
                    </Stack>
                  </CardActionArea>
                  {r.status === 'ARCHIVED' && (
                    <Box sx={{ px: 2.5, pb: 2 }}>
                      <Button size="small" onClick={() => update({ id: r.id, status: 'ACTIVE' })}>
                        Restore
                      </Button>
                    </Box>
                  )}
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
      </QueryState>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>New roadmap</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField autoFocus label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Cloud & DevOps, GATE CS, Spanish" />
            <TextField label="Description" multiline minRows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField select label="Type" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
                  {Object.entries(ROADMAP_KIND_LABEL).map(([k, v]) => (
                    <MenuItem key={k} value={k}>
                      {v}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField type="color" label="Colour" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 6 }}>
                <TextField type="date" label="Start" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              </Grid>
              <Grid size={{ xs: 6 }}>
                <TextField type="date" label="Target completion" value={f.targetDate} onChange={(e) => setF({ ...f, targetDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!f.title.trim() || c.isLoading}
            onClick={() =>
              create({ ...f, description: f.description || null, startDate: f.startDate || null, targetDate: f.targetDate || null })
                .unwrap()
                .then((r) => {
                  toast('Roadmap created — add your first subject');
                  setOpen(false);
                  navigate(`/learn/${r.id}`);
                })
                .catch((e) => toast(errorMessage(e), 'error'))
            }
          >
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
