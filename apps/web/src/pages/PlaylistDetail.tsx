import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Box,
  Button,
  Card,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  LinearProgress,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import SyncRounded from '@mui/icons-material/SyncRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import SkipNextRounded from '@mui/icons-material/SkipNextRounded';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { useDeletePlaylistMutation, useMarkPlaylistMutation, usePlaylistQuery, useRoadmapsQuery, useSyncPlaylistMutation, useUpdatePlaylistMutation, useUpdatePlaylistVideoMutation } from '../api/endpoints';
import type { PlaylistVideo } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, ErrorState, LoadingList, PageHeader, StatCard, useConfirm, useToast } from '../components/ui';
import { hours } from '../components/PlaylistsPanel';
import { clock, fmtDateTime } from '../lib/format';

export default function PlaylistDetailPage() {
  const { id = '' } = useParams();
  const theme = useTheme();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const q = usePlaylistQuery(id);
  const roadmaps = useRoadmapsQuery();
  const [updateVideo] = useUpdatePlaylistVideoMutation();
  const [updatePlaylist] = useUpdatePlaylistMutation();
  const [sync, s] = useSyncPlaylistMutation();
  const [mark] = useMarkPlaylistMutation();
  const [remove] = useDeletePlaylistMutation();
  const [filter, setFilter] = useState<'all' | 'left' | 'done'>('all');
  const [search, setSearch] = useState('');
  const [playing, setPlaying] = useState<PlaylistVideo | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const playerRef = useRef<HTMLDivElement>(null);
  const p = q.data;
  const videos = useMemo(() => (p?.videos ?? []).filter((v) => !v.removed), [p]);
  const removed = (p?.videos ?? []).filter((v) => v.removed);

  useEffect(() => {
    if (playing) playerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [playing]);

  if (q.isLoading) return <LoadingList rows={10} />;
  if (q.isError || !p) return <ErrorState error={q.error} onRetry={q.refetch} />;

  const st = p.stats;
  const shown = videos.filter((v) => (filter === 'all' || (filter === 'done' ? v.watched : !v.watched)) && (!search || v.title.toLowerCase().includes(search.toLowerCase())));
  const toggle = (v: PlaylistVideo, watched: boolean) => updateVideo({ id: v.id, playlistId: p.id, watched }).unwrap().catch((e) => toast(errorMessage(e), 'error'));
  const nextAfter = (v: PlaylistVideo) => videos.find((x) => x.position > v.position && !x.watched) ?? null;
  const playNext = () => {
    const n = st.next ? videos.find((v) => v.id === st.next!.id) : null;
    if (n) setPlaying(n);
  };

  return (
    <Box>
      <PageHeader
        eyebrow={p.channelTitle ?? 'YouTube playlist'}
        title={p.title}
        subtitle={`Last synced ${fmtDateTime(p.lastSyncedAt)}${p.roadmap ? ` · linked to ${p.roadmap.title}` : ''}`}
        actions={
          <>
            {st.next && (
              <Button variant="contained" startIcon={<PlayArrowRounded />} onClick={playNext}>
                {st.watched ? 'Continue' : 'Start'}
              </Button>
            )}
            <Button
              variant="outlined"
              startIcon={<SyncRounded />}
              disabled={s.isLoading}
              onClick={() =>
                sync(p.id)
                  .unwrap()
                  .then((r) => toast(r.added || r.removed ? `Synced: ${r.added} new, ${r.removed} removed` : 'Already up to date'))
                  .catch((e) => toast(errorMessage(e), 'error'))
              }
            >
              {s.isLoading ? 'Syncing…' : 'Sync'}
            </Button>
            <IconButton aria-label="Playlist options" onClick={(e) => setMenu(e.currentTarget)}>
              <MoreVertRounded />
            </IconButton>
            <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
              <MenuItem component="a" href={p.url} target="_blank" rel="noopener noreferrer" onClick={() => setMenu(null)}>
                <OpenInNewRounded fontSize="small" sx={{ mr: 1 }} /> Open on YouTube
              </MenuItem>
              <MenuItem onClick={() => (setMenu(null), setSettingsOpen(true))}>Settings & roadmap link</MenuItem>
              <MenuItem onClick={() => (setMenu(null), void mark({ id: p.id, watched: true }).then(() => toast('All marked watched')))}>Mark all watched</MenuItem>
              <MenuItem onClick={() => (setMenu(null), void mark({ id: p.id, watched: false }).then(() => toast('Progress reset')))}>Reset progress</MenuItem>
              <MenuItem
                sx={{ color: 'error.main' }}
                onClick={async () => {
                  setMenu(null);
                  if (await confirm({ title: `Remove “${p.title}”?`, description: 'Your watch progress for this playlist will be deleted. (Already-logged study time stays.)', danger: true, confirmLabel: 'Remove' })) {
                    await remove({ id: p.id });
                    navigate('/playlists');
                  }
                }}
              >
                Remove playlist
              </MenuItem>
            </Menu>
          </>
        }
      />

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, mb: 2 }}>
        <StatCard label="Progress" value={`${Math.round(st.percent)}%`} progress={st.percent} color={st.percent >= 100 ? 'success' : 'primary'} />
        <StatCard label="Videos done" value={`${st.watched}/${st.total}`} hint={`${st.remaining} left`} color="success" />
        <StatCard label="Time left" value={hours(st.remainingSeconds)} hint={`of ${hours(st.totalSeconds)} total`} color="warning" />
        <StatCard label="Watched" value={hours(st.watchedSeconds)} hint={p.logStudyTime ? 'counted as study time' : 'not counted as study time'} color="info" />
      </Box>

      {playing && (
        <Card ref={playerRef} sx={{ mb: 2, overflow: 'hidden' }}>
          <Box sx={{ position: 'relative', aspectRatio: '16 / 9', maxHeight: '70vh', bgcolor: '#000' }}>
            <Box
              component="iframe"
              key={playing.videoId}
              src={`https://www.youtube-nocookie.com/embed/${playing.videoId}?autoplay=1&rel=0`}
              title={playing.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
            />
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} sx={{ p: 2 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700 }} noWrap>
                {playing.position + 1}. {playing.title}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {playing.durationSeconds ? clock(playing.durationSeconds) : ''}
              </Typography>
            </Box>
            <Button
              variant="contained"
              color="success"
              startIcon={<SkipNextRounded />}
              onClick={async () => {
                const next = nextAfter(playing);
                if (!playing.watched) await toggle(playing, true);
                toast('Marked watched');
                setPlaying(next);
              }}
            >
              Mark watched & next
            </Button>
            <IconButton aria-label="Close player" onClick={() => setPlaying(null)}>
              <CloseRounded />
            </IconButton>
          </Stack>
        </Card>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 1.5 }} alignItems={{ sm: 'center' }}>
        <ToggleButtonGroup exclusive size="small" value={filter} onChange={(_, v) => v && setFilter(v)} aria-label="Filter videos">
          <ToggleButton value="all">All ({st.total})</ToggleButton>
          <ToggleButton value="left">Left ({st.remaining})</ToggleButton>
          <ToggleButton value="done">Done ({st.watched})</ToggleButton>
        </ToggleButtonGroup>
        <TextField
          placeholder="Search videos…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ maxWidth: { sm: 300 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search videos' } }}
        />
      </Stack>
      <LinearProgress variant="determinate" value={st.percent} sx={{ mb: 2 }} aria-label="Playlist progress" />

      {shown.length === 0 ? (
        <EmptyState compact title={filter === 'done' ? 'Nothing watched yet' : filter === 'left' ? 'All done! 🎉' : 'No videos match'} />
      ) : (
        <Stack spacing={1}>
          {shown.map((v) => {
            const isNext = st.next?.id === v.id;
            return (
              <Paper
                key={v.id}
                sx={{
                  p: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  borderColor: isNext ? 'primary.main' : playing?.id === v.id ? 'success.main' : undefined,
                  bgcolor: isNext ? alpha(theme.palette.primary.main, 0.06) : undefined,
                  opacity: v.watched ? 0.7 : 1,
                }}
              >
                <Checkbox checked={v.watched} onChange={(e) => void toggle(v, e.target.checked)} inputProps={{ 'aria-label': `Watched: ${v.title}` }} icon={undefined} checkedIcon={<CheckCircleRounded color="success" />} />
                <Typography variant="body2" color="text.secondary" sx={{ width: 32, textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                  {v.position + 1}
                </Typography>
                <Box
                  role="button"
                  tabIndex={0}
                  aria-label={`Play ${v.title}`}
                  onClick={() => setPlaying(v)}
                  onKeyDown={(e) => e.key === 'Enter' && setPlaying(v)}
                  sx={{ position: 'relative', width: { xs: 96, sm: 128 }, aspectRatio: '16 / 9', flexShrink: 0, borderRadius: 1.5, overflow: 'hidden', bgcolor: 'action.hover', cursor: 'pointer' }}
                >
                  {v.thumbnailUrl && <Box component="img" src={v.thumbnailUrl} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
                  {v.durationSeconds !== null && (
                    <Box sx={{ position: 'absolute', right: 4, bottom: 4, px: 0.5, borderRadius: 0.5, bgcolor: 'rgba(0,0,0,0.8)', color: '#fff', fontSize: 11, fontWeight: 700 }}>{clock(v.durationSeconds)}</Box>
                  )}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    sx={{ fontWeight: 600, cursor: 'pointer', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', textDecoration: v.watched ? 'line-through' : 'none' }}
                    onClick={() => setPlaying(v)}
                  >
                    {v.title}
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    {isNext && <Chip size="small" color="primary" label="Up next" sx={{ height: 20 }} />}
                    {v.watchedAt && (
                      <Typography variant="caption" color="text.secondary">
                        watched {fmtDateTime(v.watchedAt)}
                      </Typography>
                    )}
                  </Stack>
                </Box>
                <Tooltip title="Open on YouTube">
                  <IconButton size="small" href={`https://www.youtube.com/watch?v=${v.videoId}&list=${p.youtubeId}`} target="_blank" rel="noopener noreferrer" aria-label="Open on YouTube">
                    <OpenInNewRounded fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Mark everything up to here watched">
                  <Button size="small" sx={{ display: { xs: 'none', md: 'inline-flex' } }} onClick={() => mark({ id: p.id, watched: true, upToPosition: v.position }).then(() => toast(`Marked 1–${v.position + 1} watched`))}>
                    Up to here
                  </Button>
                </Tooltip>
              </Paper>
            );
          })}
        </Stack>
      )}
      {removed.length > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
          {removed.length} video{removed.length > 1 ? 's were' : ' was'} removed from the playlist on YouTube and {removed.length > 1 ? 'are' : 'is'} no longer counted.
        </Typography>
      )}

      <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Playlist settings</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ pt: 1 }}>
            <Grid size={12}>
              <TextField label="Title" defaultValue={p.title} onBlur={(e) => e.target.value.trim() && e.target.value !== p.title && updatePlaylist({ id: p.id, title: e.target.value.trim() })} />
            </Grid>
            <Grid size={12}>
              <TextField select label="Linked roadmap" value={p.roadmapId ?? ''} onChange={(e) => updatePlaylist({ id: p.id, roadmapId: e.target.value || null })}>
                <MenuItem value="">—</MenuItem>
                {(roadmaps.data ?? []).map((r) => (
                  <MenuItem key={r.id} value={r.id}>
                    {r.title}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={12}>
              <FormControlLabel control={<Switch checked={p.logStudyTime} onChange={(e) => updatePlaylist({ id: p.id, logStudyTime: e.target.checked })} />} label="Count watched videos as study time" />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSettingsOpen(false)}>Done</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
