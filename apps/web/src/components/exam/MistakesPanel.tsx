import { useState } from 'react';
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import CheckRounded from '@mui/icons-material/CheckRounded';
import UndoRounded from '@mui/icons-material/UndoRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import EditNoteRounded from '@mui/icons-material/EditNoteRounded';
import { useCreateMistakeMutation, useDeleteMistakeMutation, useMistakesQuery, useUpdateMistakeMutation } from '../../api/endpoints';
import type { Mistake } from '../../api/types';
import { EmptyState, QueryState, useConfirm, useToast } from '../ui';
import { TopicPicker } from '../TopicPicker';
import { fmtDate } from '../../lib/format';

/** Mistake notebook: auto-filled from wrong exam answers and failed DSA attempts; add your own lessons. */
export function MistakesPanel({ source }: { source?: 'EXAM' | 'DSA' }) {
  const [status, setStatus] = useState<'open' | 'resolved'>('open');
  const q = useMistakesQuery({ status, source });
  const [update] = useUpdateMistakeMutation();
  const [remove] = useDeleteMistakeMutation();
  const [create] = useCreateMistakeMutation();
  const confirm = useConfirm();
  const toast = useToast();
  const [noteFor, setNoteFor] = useState<Mistake | null>(null);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [nm, setNm] = useState({ title: '', note: '', topicId: null as string | null });
  return (
    <Box>
      <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
        <Tabs value={status} onChange={(_, v) => setStatus(v)}>
          <Tab value="open" label="To fix" />
          <Tab value="resolved" label="Resolved" />
        </Tabs>
        <Box sx={{ flex: 1 }} />
        <Button startIcon={<AddRounded />} onClick={() => setAdding(true)}>
          Add mistake
        </Button>
      </Stack>
      <QueryState q={q} empty={<EmptyState compact title={status === 'open' ? 'No open mistakes' : 'Nothing resolved yet'} description="Wrong answers from submitted tests land here automatically with the correct answer and explanation." />}>
        {(list) => (
          <Stack spacing={1}>
            {list.map((m) => (
              <Paper key={m.id} sx={{ p: 2 }}>
                <Stack direction="row" spacing={1} alignItems="flex-start">
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={0.75} sx={{ mb: 0.5 }} flexWrap="wrap" useFlexGap>
                      <Chip size="small" label={m.source.toLowerCase()} />
                      {m.topic && <Chip size="small" variant="outlined" label={m.topic.title} />}
                      {m.dsaProblem && <Chip size="small" variant="outlined" label={m.dsaProblem.title} />}
                      <Typography variant="caption" color="text.secondary">
                        {fmtDate(m.createdAt)}
                      </Typography>
                    </Stack>
                    <Typography sx={{ fontWeight: 600, whiteSpace: 'pre-wrap' }}>{m.title}</Typography>
                    {m.yourAnswer && (
                      <Typography variant="body2" color="error.main">
                        Your answer: {m.yourAnswer}
                      </Typography>
                    )}
                    {m.correctAnswer && (
                      <Typography variant="body2" color="success.main">
                        Correct: {m.correctAnswer}
                      </Typography>
                    )}
                    {m.explanation && (
                      <Typography variant="body2" color="text.secondary">
                        {m.explanation}
                      </Typography>
                    )}
                    {m.note && (
                      <Typography variant="body2" sx={{ mt: 0.5, fontStyle: 'italic' }}>
                        Lesson: {m.note}
                      </Typography>
                    )}
                  </Box>
                  <Stack direction="row">
                    <Tooltip title="Write the lesson">
                      <IconButton size="small" aria-label="Add lesson note" onClick={() => (setNoteFor(m), setNote(m.note ?? ''))}>
                        <EditNoteRounded fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={m.resolvedAt ? 'Reopen' : 'Mark resolved'}>
                      <IconButton size="small" color={m.resolvedAt ? 'default' : 'success'} aria-label={m.resolvedAt ? 'Reopen' : 'Resolve'} onClick={() => update({ id: m.id, resolved: !m.resolvedAt }).then(() => toast(m.resolvedAt ? 'Reopened' : 'Resolved'))}>
                        {m.resolvedAt ? <UndoRounded fontSize="small" /> : <CheckRounded fontSize="small" />}
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton size="small" aria-label="Delete mistake" onClick={async () => (await confirm({ title: 'Delete this mistake?', danger: true, confirmLabel: 'Delete' })) && remove({ id: m.id })}>
                        <DeleteOutlineRounded fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}
      </QueryState>
      <Dialog open={Boolean(noteFor)} onClose={() => setNoteFor(null)} fullWidth maxWidth="sm">
        <DialogTitle>What will you do differently?</DialogTitle>
        <DialogContent>
          <TextField sx={{ mt: 1 }} autoFocus multiline minRows={3} label="Lesson / correction" value={note} onChange={(e) => setNote(e.target.value)} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNoteFor(null)}>Cancel</Button>
          <Button variant="contained" onClick={() => noteFor && update({ id: noteFor.id, note }).then(() => setNoteFor(null))}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={adding} onClose={() => setAdding(false)} fullWidth maxWidth="sm">
        <DialogTitle>Add mistake</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField autoFocus label="What went wrong?" value={nm.title} onChange={(e) => setNm({ ...nm, title: e.target.value })} />
            <TextField multiline minRows={2} label="Lesson" value={nm.note} onChange={(e) => setNm({ ...nm, note: e.target.value })} />
            <TopicPicker value={nm.topicId} onChange={(id) => setNm({ ...nm, topicId: id })} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAdding(false)}>Cancel</Button>
          <Button variant="contained" disabled={!nm.title.trim()} onClick={() => create(nm).then(() => (setAdding(false), setNm({ title: '', note: '', topicId: null })))}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
