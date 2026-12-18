import { useState } from 'react';
import { Box, Button } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import { PageHeader } from '../components/ui';
import { AddPlaylistDialog, PlaylistsPanel } from '../components/PlaylistsPanel';

export default function PlaylistsPage() {
  const [open, setOpen] = useState(false);
  return (
    <Box>
      <PageHeader
        eyebrow="Learn from YouTube"
        title="Playlists"
        subtitle="Import any public YouTube playlist (System Design, DSA, AI…) and track every video: what’s done, what’s left and how many hours remain."
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen(true)}>
            Add playlist
          </Button>
        }
      />
      <PlaylistsPanel />
      <AddPlaylistDialog open={open} onClose={() => setOpen(false)} />
    </Box>
  );
}
