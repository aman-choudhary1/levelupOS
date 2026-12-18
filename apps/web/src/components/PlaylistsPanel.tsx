import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Card, CardActionArea, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, LinearProgress, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import SmartDisplayRounded from '@mui/icons-material/SmartDisplayRounded';
import PlayCircleRounded from '@mui/icons-material/PlayCircleRounded';
import { useCreatePlaylistMutation, usePlaylistsQuery, useRoadmapsQuery } from '../api/endpoints';
import type { Playlist } from '../api/types';
import { apiError, errorMessage } from '../api/base';
import { EmptyState, LoadingCards, QueryState, useToast } from './ui';
import { minutesLabel } from '../lib/format';

export const hours = (s: number) => minutesLabel(Math.round(s / 60));

export function AddPlaylistDialog({ open, onClose, roadmapId }: { open: boolean; onClose: () => void; roadmapId?: string }) {
  const roadmaps = useRoadmapsQuery(undefined, { skip: !open });
  const [create, c] = useCreatePlaylistMutation();
  const toast = useToast();
  const navigate = useNavigate();
  const [f, setF] = useState({ url: '', roadmapId: roadmapId ?? '', logStudyTime: true });
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setError(null);
    try {
      const p = await create({ url: f.url, roadmapId: f.roadmapId || null, logStudyTime: f.logStudyTime }).unwrap();
      toast(`Imported ${p.imported} videos from “${p.title}”`);
      setF({ url: '', roadmapId: roadmapId ?? '', logStudyTime: true });
      onClose();
      navigate(`/playlists/${p.id}`);
    } catch (e) {
      const err = apiError(e);
      if (err?.code === 'CONFLICT' && (err.details as { id?: string })?.id) {
        toast('This playlist is already added — opening it', 'info');
        onClose();
        navigate(`/playlists/${(err.details as { id: string }).id}`);
      } else setError(errorMessage(e));
    }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Add YouTube playlist</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            autoFocus
            label="Playlist link"
            placeholder="https://www.youtube.com/playlist?list=…"
            value={f.url}
            onChange={(e) => setF({ ...f, url: e.target.value })}
            helperText="Paste a playlist link (or any video link that contains “list=”). Public and unlisted playlists work."
            onKeyDown={(e) => e.key === 'Enter' && f.url.trim() && void submit()}
          />
          <TextField select label="Link to roadmap (optional)" value={f.roadmapId} onChange={(e) => setF({ ...f, roadmapId: e.target.value })}>
            <MenuItem value="">—</MenuItem>
            {(roadmaps.data ?? []).map((r) => (
              <MenuItem key={r.id} value={r.id}>
                {r.title}
              </MenuItem>
            ))}
          </TextField>
          <FormControlLabel control={<Switch checked={f.logStudyTime} onChange={(e) => setF({ ...f, logStudyTime: e.target.checked })} />} label="Count watched videos as study time (adds the video length to your stats)" />
          {c.isLoading && (
            <Box>
              <Typography variant="body2" color="text.secondary">
                Fetching all videos from YouTube… big playlists can take a few seconds.
              </Typography>
              <LinearProgress sx={{ mt: 1 }} />
            </Box>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!f.url.trim() || c.isLoading} onClick={() => void submit()}>
          Import playlist
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function PlaylistCard({ p }: { p: Playlist }) {
  const navigate = useNavigate();
  const s = p.stats;
  return (
    <Card sx={{ height: '100%' }}>
      <CardActionArea onClick={() => navigate(`/playlists/${p.id}`)} sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
        <Box sx={{ position: 'relative', aspectRatio: '16 / 9', bgcolor: 'action.hover', overflow: 'hidden' }}>
          {p.thumbnailUrl && <Box component="img" src={p.thumbnailUrl} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
          <Chip size="small" label={`${s.watched}/${s.total} videos`} sx={{ position: 'absolute', right: 8, bottom: 8, bgcolor: 'rgba(0,0,0,0.75)', color: '#fff' }} />
          {s.percent >= 100 && <Chip size="small" color="success" label="Completed" sx={{ position: 'absolute', left: 8, top: 8 }} />}
        </Box>
        <Box sx={{ p: 2, flex: 1, display: 'flex', flexDirection: 'column' }}>
          <Typography sx={{ fontWeight: 700, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.title}</Typography>
          <Typography variant="caption" color="text.secondary">
            {[p.channelTitle, p.roadmap?.title].filter(Boolean).join(' · ') || 'YouTube'}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: 1.5 }}>
            <LinearProgress variant="determinate" value={s.percent} sx={{ flex: 1 }} color={s.percent >= 100 ? 'success' : 'primary'} aria-label={`${p.title} progress`} />
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {Math.round(s.percent)}%
            </Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
            {s.remaining} left · {hours(s.remainingSeconds)} remaining of {hours(s.totalSeconds)}
          </Typography>
          {s.next && (
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 1, color: 'primary.main' }}>
              <PlayCircleRounded fontSize="small" />
              <Typography variant="caption" noWrap sx={{ fontWeight: 600 }}>
                Next: {s.next.title}
              </Typography>
            </Stack>
          )}
        </Box>
      </CardActionArea>
    </Card>
  );
}

/** Grid of playlists (optionally only those linked to one roadmap) with an add button. */
export function PlaylistsPanel({ roadmapId, compactHeader }: { roadmapId?: string; compactHeader?: boolean }) {
  const q = usePlaylistsQuery(roadmapId ? { roadmapId } : undefined);
  const [open, setOpen] = useState(false);
  return (
    <Box>
      {compactHeader && (
        <Stack direction="row" justifyContent="flex-end" sx={{ mb: 2 }}>
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen(true)}>
            Add playlist
          </Button>
        </Stack>
      )}
      <QueryState
        q={q}
        loading={<LoadingCards count={3} height={260} />}
        empty={
          <EmptyState
            icon={<SmartDisplayRounded />}
            title="No playlists yet"
            description="Paste a YouTube playlist link — every video is imported so you can tick them off and see exactly how much is left."
            action={
              <Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen(true)}>
                Add playlist
              </Button>
            }
          />
        }
      >
        {(list) => (
          <Grid container spacing={2}>
            {list.map((p) => (
              <Grid key={p.id} size={{ xs: 12, sm: 6, lg: 4, xl: 3 }}>
                <PlaylistCard p={p} />
              </Grid>
            ))}
          </Grid>
        )}
      </QueryState>
      <AddPlaylistDialog open={open} onClose={() => setOpen(false)} roadmapId={roadmapId} />
    </Box>
  );
}
