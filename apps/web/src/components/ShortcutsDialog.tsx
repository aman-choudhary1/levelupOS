import { Chip, Dialog, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import { ALL_NAV } from './nav';

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rows: [string, string][] = [
    ['Ctrl / ⌘ + K', 'Command palette & global search'],
    ['/', 'Search'],
    ['n', 'New task (natural language)'],
    ['?', 'This help'],
    ...ALL_NAV.filter((n) => n.shortcut).map((n) => [n.shortcut!, `Go to ${n.label}`] as [string, string]),
  ];
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Keyboard shortcuts</DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          {rows.map(([k, d]) => (
            <Stack key={k} direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="body2">{d}</Typography>
              <Chip size="small" label={k} variant="outlined" sx={{ fontFamily: 'monospace' }} />
            </Stack>
          ))}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
