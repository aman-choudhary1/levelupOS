import { useEffect, useMemo, useState } from 'react';
import { alpha, Box, Button, Card, Chip, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, MenuItem, Stack, Switch, TextField, Tooltip, Typography, FormControlLabel, useTheme } from '@mui/material';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import StarRounded from '@mui/icons-material/StarRounded';
import StarBorderRounded from '@mui/icons-material/StarBorderRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import MicRounded from '@mui/icons-material/MicRounded';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import { ENGLISH_CATEGORY_LABEL, FRAMEWORK_HINT, FRAMEWORK_TEMPLATE, type AnswerFramework } from '@levelup/shared';
import { useCreateEnglishQuestionMutation, useEnglishQuestionsQuery, useUpdateEnglishQuestionMutation } from '../../api/endpoints';
import type { EnglishQuestion } from '../../api/types';
import { errorMessage } from '../../api/base';
import { MarkdownEditor } from '../Markdown';
import { EmptyState, LoadingList, useToast } from '../ui';
import { relativeDay, todayIso } from '../../lib/format';
import { catLabel, type PromptQ } from './Practice';

function QuestionRow({ q, onPractice }: { q: EnglishQuestion; onPractice: (q: PromptQ) => void }) {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState(q.answer ?? '');
  const [update, u] = useUpdateEnglishQuestionMutation();
  const toast = useToast();
  const theme = useTheme();
  useEffect(() => setAnswer(q.answer ?? ''), [q.answer]);
  const dirty = answer !== (q.answer ?? '');
  const patch = (body: Record<string, unknown>, msg?: string) =>
    update({ id: q.id, ...body })
      .unwrap()
      .then(() => msg && toast(msg))
      .catch((e) => toast(errorMessage(e), 'error'));
  const words = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  return (
    <Card sx={{ overflow: 'hidden', borderLeft: 4, borderColor: q.ready ? 'success.main' : 'transparent' }} data-testid="bank-question">
      <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.5, py: 1 }}>
        <IconButton size="small" aria-label={q.favorite ? 'Unstar' : 'Star'} onClick={() => void patch({ favorite: !q.favorite })}>
          {q.favorite ? <StarRounded color="warning" fontSize="small" /> : <StarBorderRounded fontSize="small" />}
        </IconButton>
        <Box sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setOpen(!open)}>
          <Typography sx={{ fontWeight: 600 }}>{q.question}</Typography>
          <Typography variant="caption" color="text.secondary">
            {[catLabel(q.category), q.framework, q._count?.attempts ? `practised ${q._count.attempts}×` : 'not practised yet', q.bestScore !== null && q.bestScore !== undefined ? `best ${q.bestScore}` : null, q.lastPracticedAt ? relativeDay(q.lastPracticedAt.slice(0, 10), todayIso()) : null]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
        </Box>
        {q.ready && <Chip size="small" color="success" icon={<CheckCircleRounded />} label="Ready" sx={{ display: { xs: 'none', sm: 'flex' } }} />}
        <Tooltip title="Practise this out loud">
          <IconButton aria-label={`Practise: ${q.question}`} color="primary" onClick={() => onPractice(q)}>
            <MicRounded />
          </IconButton>
        </Tooltip>
        <IconButton aria-label={open ? 'Collapse' : 'Prepare answer'} onClick={() => setOpen(!open)}>
          <ExpandMoreRounded sx={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
        </IconButton>
      </Stack>
      <Collapse in={open} unmountOnExit>
        <Box sx={{ px: 2, pb: 2, pt: 0.5, bgcolor: alpha(theme.palette.primary.main, 0.03) }}>
          {q.tips && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              💡 {q.tips}
            </Typography>
          )}
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }} flexWrap="wrap" useFlexGap>
            <TextField select size="small" label="Framework" value={q.framework} onChange={(e) => void patch({ framework: e.target.value })} sx={{ minWidth: 220 }}>
              {(['STAR', 'PREP', 'PPF', 'FREE'] as AnswerFramework[]).map((f) => (
                <MenuItem key={f} value={f}>
                  {f} — {FRAMEWORK_HINT[f]}
                </MenuItem>
              ))}
            </TextField>
            {!answer.trim() && q.framework !== 'FREE' && (
              <Button size="small" onClick={() => setAnswer(FRAMEWORK_TEMPLATE[q.framework])}>
                Insert {q.framework} template
              </Button>
            )}
          </Stack>
          <MarkdownEditor value={answer} onChange={setAnswer} minRows={6} label="My prepared answer" placeholder="Write key points, not a speech to memorise. Bullet points work best." />
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
            <Button variant="contained" size="small" disabled={!dirty || u.isLoading} onClick={() => void patch({ answer }, 'Answer saved')}>
              Save answer
            </Button>
            <FormControlLabel control={<Switch checked={q.ready} onChange={(e) => void patch({ ready: e.target.checked }, e.target.checked ? 'Marked ready 💪' : undefined)} />} label="I can answer this confidently" />
            <Typography variant="caption" color="text.secondary">
              {words} words · {words ? `≈ ${Math.max(1, Math.round(words / 130))} min spoken` : 'aim for 1–2 minutes when spoken'}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Button size="small" color="inherit" onClick={() => void patch({ archived: true }, 'Question hidden')}>
              Hide question
            </Button>
          </Stack>
        </Box>
      </Collapse>
    </Card>
  );
}

export function BankTab({ onPractice }: { onPractice: (q: PromptQ) => void }) {
  const q = useEnglishQuestionsQuery();
  const [cat, setCat] = useState('');
  const [onlyTodo, setOnlyTodo] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ question: '', category: 'custom', framework: 'PREP' });
  const [create, c] = useCreateEnglishQuestionMutation();
  const toast = useToast();
  const all = useMemo(() => q.data ?? [], [q.data]);
  const cats = useMemo(() => {
    const m = new Map<string, { total: number; ready: number }>();
    for (const x of all) {
      const r = m.get(x.category) ?? { total: 0, ready: 0 };
      r.total++;
      if (x.ready) r.ready++;
      m.set(x.category, r);
    }
    return [...m.entries()];
  }, [all]);
  if (q.isLoading) return <LoadingList />;
  const list = all.filter((x) => (!cat || x.category === cat) && (!onlyTodo || !x.ready));
  const ready = all.filter((x) => x.ready).length;
  return (
    <Box>
      <Card sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <Box sx={{ minWidth: 200 }}>
            <Typography variant="h4" sx={{ fontWeight: 800 }}>
              {ready}/{all.length} answers ready
            </Typography>
            <LinearProgress variant="determinate" value={all.length ? (ready / all.length) * 100 : 0} color="success" sx={{ height: 6, borderRadius: 3, mt: 0.5 }} />
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            Prepare key points for each question, practise it out loud, then mark it ready. Aim to have every Introduction and HR answer ready before your first interview.
          </Typography>
          <Button variant="outlined" startIcon={<AddRounded />} onClick={() => setAdding(true)}>
            Add my question
          </Button>
        </Stack>
      </Card>
      <Stack direction="row" spacing={1} sx={{ mb: 1.5 }} flexWrap="wrap" useFlexGap alignItems="center">
        <Chip label={`All ${all.length}`} color={cat ? 'default' : 'primary'} onClick={() => setCat('')} />
        {cats.map(([k, v]) => (
          <Chip key={k} label={`${catLabel(k)} ${v.ready}/${v.total}`} color={cat === k ? 'primary' : 'default'} variant={cat === k ? 'filled' : 'outlined'} onClick={() => setCat(k)} />
        ))}
        <Box sx={{ flex: 1 }} />
        <FormControlLabel control={<Switch size="small" checked={onlyTodo} onChange={(e) => setOnlyTodo(e.target.checked)} />} label="Not ready only" />
      </Stack>
      {list.length === 0 ? (
        <EmptyState title="Nothing here" description="All answers in this category are ready. Great work!" compact />
      ) : (
        <Stack spacing={1}>
          {list.map((x) => (
            <QuestionRow key={x.id} q={x} onPractice={onPractice} />
          ))}
        </Stack>
      )}
      <Dialog open={adding} onClose={() => setAdding(false)} fullWidth maxWidth="sm">
        <DialogTitle>Add an interview question</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Question" value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} autoFocus placeholder="e.g. Explain your final-year project" />
            <TextField select label="Category" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
              {Object.entries(ENGLISH_CATEGORY_LABEL).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Framework" value={draft.framework} onChange={(e) => setDraft({ ...draft, framework: e.target.value })}>
              {(['STAR', 'PREP', 'PPF', 'FREE'] as AnswerFramework[]).map((f) => (
                <MenuItem key={f} value={f}>
                  {f} — {FRAMEWORK_HINT[f]}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAdding(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={draft.question.trim().length < 3 || c.isLoading}
            onClick={() =>
              create(draft)
                .unwrap()
                .then(() => {
                  toast('Question added');
                  setAdding(false);
                  setDraft({ question: '', category: 'custom', framework: 'PREP' });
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
