import { useState } from 'react';
import { alpha, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useTheme } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { useCreatePhraseMutation, useEnglishPhrasesQuery, useReviewPhraseMutation, useUpdatePhraseMutation } from '../../api/endpoints';
import type { EnglishPhrase } from '../../api/types';
import { errorMessage } from '../../api/base';
import { EmptyState, LoadingList, useToast } from '../ui';
import { relativeDay, todayIso } from '../../lib/format';

const KIND_LABEL = { phrase: 'Phrase', word: 'Word', correction: 'Common mistake' } as const;

function Flashcards() {
  const due = useEnglishPhrasesQuery({ scope: 'due' });
  const [review, r] = useReviewPhraseMutation();
  const [revealed, setRevealed] = useState(false);
  const toast = useToast();
  const theme = useTheme();
  if (due.isLoading) return <LoadingList rows={3} />;
  const card = due.data?.[0];
  if (!card) return <EmptyState title="All caught up 🎉" description="No phrases due today. Add your own words and corrections below — they come back on a 1 · 3 · 7 · 15 · 30-day rhythm." compact />;
  const grade = (g: 'again' | 'good' | 'easy') =>
    review({ id: card.id, grade: g })
      .unwrap()
      .then((x) => {
        setRevealed(false);
        toast(g === 'again' ? 'See you tomorrow' : `Next review ${relativeDay(x.dueDate, todayIso())}`);
      })
      .catch((e) => toast(errorMessage(e), 'error'));
  const isCorrection = card.kind === 'correction';
  const [wrong, right] = isCorrection ? card.text.split('→').map((s) => s.trim()) : [card.text, ''];
  return (
    <Card sx={{ p: 3, mb: 2, textAlign: 'center', background: `linear-gradient(135deg, ${alpha(theme.palette.primary.main, 0.08)}, transparent)` }} data-testid="phrase-card">
      <Typography variant="overline" color="text.secondary">
        {KIND_LABEL[card.kind]} · {due.data!.length} due today
      </Typography>
      {isCorrection ? (
        <Typography variant="h3" sx={{ my: 2, fontWeight: 700 }}>
          Fix this: “{wrong}”
        </Typography>
      ) : (
        <Typography variant="h3" sx={{ my: 2, fontWeight: 800 }}>
          {card.text}
        </Typography>
      )}
      {!revealed ? (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {isCorrection ? 'Say the correct sentence out loud, then check.' : 'Say it in a sentence of your own, out loud. Then check.'}
          </Typography>
          <Button variant="contained" onClick={() => setRevealed(true)}>
            Show answer
          </Button>
        </>
      ) : (
        <Box>
          {isCorrection && right && (
            <Typography variant="h4" color="success.main" sx={{ fontWeight: 700, mb: 1 }}>
              ✅ {right}
            </Typography>
          )}
          {card.meaning && <Typography sx={{ mb: 1 }}>{card.meaning}</Typography>}
          {card.example && (
            <Typography color="text.secondary" sx={{ fontStyle: 'italic', mb: 2 }}>
              “{card.example}”
            </Typography>
          )}
          <Stack direction="row" spacing={1} justifyContent="center">
            <Button variant="outlined" color="error" disabled={r.isLoading} onClick={() => void grade('again')}>
              Again
            </Button>
            <Button variant="contained" disabled={r.isLoading} onClick={() => void grade('good')}>
              Got it
            </Button>
            <Button variant="outlined" color="success" disabled={r.isLoading} onClick={() => void grade('easy')}>
              Easy
            </Button>
          </Stack>
        </Box>
      )}
    </Card>
  );
}

export function PhrasesTab() {
  const all = useEnglishPhrasesQuery({ scope: 'all' });
  const [create, c] = useCreatePhraseMutation();
  const [update] = useUpdatePhraseMutation();
  const [kind, setKind] = useState<'all' | EnglishPhrase['kind']>('all');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ kind: 'word', text: '', meaning: '', example: '' });
  const toast = useToast();
  const list = (all.data ?? []).filter((p) => kind === 'all' || p.kind === kind);
  return (
    <Box>
      <Flashcards />
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }} flexWrap="wrap" useFlexGap>
        <ToggleButtonGroup size="small" exclusive value={kind} onChange={(_, v) => v && setKind(v)}>
          <ToggleButton value="all">All</ToggleButton>
          <ToggleButton value="phrase">Phrases</ToggleButton>
          <ToggleButton value="word">Words</ToggleButton>
          <ToggleButton value="correction">Mistakes</ToggleButton>
        </ToggleButtonGroup>
        <Box sx={{ flex: 1 }} />
        <Button variant="outlined" startIcon={<AddRounded />} onClick={() => setOpen(true)}>
          Add word / phrase / mistake
        </Button>
      </Stack>
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
        {list.map((p) => (
          <Card key={p.id} sx={{ p: 1.5 }}>
            <Stack direction="row" spacing={1} alignItems="flex-start">
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700 }}>{p.text}</Typography>
                {p.meaning && (
                  <Typography variant="body2" color="text.secondary">
                    {p.meaning}
                  </Typography>
                )}
                <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                  <Chip size="small" variant="outlined" label={KIND_LABEL[p.kind]} sx={{ height: 20 }} />
                  <Typography variant="caption" color="text.secondary">
                    review {relativeDay(p.dueDate, todayIso())}
                  </Typography>
                </Stack>
              </Box>
              <IconButton size="small" aria-label={`Remove ${p.text}`} onClick={() => void update({ id: p.id, archived: true })}>
                <DeleteOutlineRounded fontSize="small" />
              </IconButton>
            </Stack>
          </Card>
        ))}
      </Box>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Add to your English notebook</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField select label="Type" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
              <MenuItem value="word">New word</MenuItem>
              <MenuItem value="phrase">Useful phrase</MenuItem>
              <MenuItem value="correction">My common mistake (wrong → right)</MenuItem>
            </TextField>
            <TextField label={draft.kind === 'correction' ? 'Wrong → Right' : 'Word or phrase'} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder={draft.kind === 'correction' ? 'I am having doubt → I have a question' : ''} autoFocus />
            <TextField label="Meaning / rule" value={draft.meaning} onChange={(e) => setDraft({ ...draft, meaning: e.target.value })} />
            <TextField label="Example sentence" value={draft.example} onChange={(e) => setDraft({ ...draft, example: e.target.value })} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!draft.text.trim() || c.isLoading}
            onClick={() =>
              create({ ...draft, meaning: draft.meaning || null, example: draft.example || null })
                .unwrap()
                .then(() => {
                  toast('Added — first review tomorrow');
                  setOpen(false);
                  setDraft({ kind: draft.kind, text: '', meaning: '', example: '' });
                })
                .catch((e) => toast(errorMessage(e), 'error'))
            }
          >
            Add
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
