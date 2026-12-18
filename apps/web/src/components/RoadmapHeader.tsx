import { useState } from 'react';
import { Box, Button, Card, Dialog, DialogActions, DialogContent, DialogTitle, Grid, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import EditRounded from '@mui/icons-material/EditRounded';
import { useUpdateRoadmapMutation } from '../api/endpoints';
import type { RoadmapDetail } from '../api/types';
import { errorMessage } from '../api/base';
import { useToast } from './ui';
import { fmtDate, minutesLabel } from '../lib/format';

/** Progress summary + editable roadmap metadata. */
export function RoadmapHeader({ rm }: { rm: RoadmapDetail }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: rm.title, description: rm.description ?? '', startDate: rm.startDate ?? '', targetDate: rm.targetDate ?? '' });
  const [update, u] = useUpdateRoadmapMutation();
  const toast = useToast();
  const p = rm.progress;
  return (
    <Card sx={{ p: 2.5, mb: 2 }}>
      <Grid container spacing={2} alignItems="center">
        <Grid size={{ xs: 12, md: 6 }}>
          <Stack direction="row" alignItems="baseline" spacing={1.5}>
            <Typography sx={{ fontSize: 40, fontWeight: 800, lineHeight: 1 }}>{Math.round(p.percent)}%</Typography>
            <Typography color="text.secondary">
              {p.completed} of {p.total} topics complete · {p.mastered} mastered · {p.learning} in progress
            </Typography>
          </Stack>
          <LinearProgress variant="determinate" value={p.percent} sx={{ mt: 1.5 }} aria-label="Roadmap progress" />
        </Grid>
        <Grid size={{ xs: 6, md: 2 }}>
          <Typography variant="caption" color="text.secondary">
            Studied
          </Typography>
          <Typography sx={{ fontWeight: 700 }}>{minutesLabel(rm.studyMinutes)}</Typography>
        </Grid>
        <Grid size={{ xs: 6, md: 2 }}>
          <Typography variant="caption" color="text.secondary">
            Target
          </Typography>
          <Typography sx={{ fontWeight: 700 }}>{fmtDate(rm.targetDate)}</Typography>
        </Grid>
        <Grid size={{ xs: 12, md: 2 }} sx={{ textAlign: { md: 'right' } }}>
          <Button
            startIcon={<EditRounded />}
            onClick={() => {
              setF({ title: rm.title, description: rm.description ?? '', startDate: rm.startDate ?? '', targetDate: rm.targetDate ?? '' });
              setOpen(true);
            }}
          >
            Edit
          </Button>
        </Grid>
      </Grid>
      {rm.description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {rm.description}
        </Typography>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Edit roadmap</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            <TextField label="Description" multiline minRows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <TextField type="date" label="Start" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField type="date" label="Target completion" value={f.targetDate} onChange={(e) => setF({ ...f, targetDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!f.title.trim() || u.isLoading}
            onClick={() =>
              update({ id: rm.id, title: f.title, description: f.description || null, startDate: f.startDate || null, targetDate: f.targetDate || null })
                .unwrap()
                .then(() => (toast('Roadmap updated'), setOpen(false)))
                .catch((e) => toast(errorMessage(e), 'error'))
            }
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
