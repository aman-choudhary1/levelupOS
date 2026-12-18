import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Pagination,
  Paper,
  Radio,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import UploadFileRounded from '@mui/icons-material/UploadFileRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import DoneAllRounded from '@mui/icons-material/DoneAllRounded';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import {
  useBulkReviewMutation,
  useCreateQuestionMutation,
  useDeleteQuestionMutation,
  useImportQuestionsMutation,
  useQuestionStatsQuery,
  useQuestionsQuery,
  useUpdateQuestionMutation,
} from '../../api/endpoints';
import type { Question, Subject } from '../../api/types';
import { errorMessage, apiError } from '../../api/base';
import { EmptyState, ErrorState, LoadingList, StatusChip, useConfirm, useToast } from '../ui';
import { TopicPicker } from '../TopicPicker';

interface Draft {
  section: 'TECHNICAL' | 'GENERAL';
  stem: string;
  explanation: string;
  sourceLabel: string;
  reviewStatus: string;
  subjectId: string;
  topicId: string | null;
  options: { text: string; isCorrect: boolean }[];
}
const blank = (): Draft => ({
  section: 'TECHNICAL',
  stem: '',
  explanation: '',
  sourceLabel: 'Manual entry',
  reviewStatus: 'REVIEWED',
  subjectId: '',
  topicId: null,
  options: [0, 1, 2, 3].map((i) => ({ text: '', isCorrect: i === 0 })),
});

function QuestionDialog({ open, onClose, question, subjects }: { open: boolean; onClose: () => void; question: Question | null; subjects: Subject[] }) {
  const [d, setD] = useState<Draft>(blank());
  const [create, c] = useCreateQuestionMutation();
  const [update, u] = useUpdateQuestionMutation();
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    setD(
      question
        ? {
            section: question.section,
            stem: question.stem,
            explanation: question.explanation ?? '',
            sourceLabel: question.sourceLabel,
            reviewStatus: question.reviewStatus,
            subjectId: question.subjectId ?? question.topic?.subject.id ?? '',
            topicId: question.topicId,
            options: question.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
          }
        : blank(),
    );
  }, [open, question]);
  const valid = d.stem.trim().length >= 3 && d.options.filter((o) => o.text.trim()).length >= 2 && d.options.some((o) => o.isCorrect && o.text.trim());
  const save = async () => {
    const body = { ...d, explanation: d.explanation || null, subjectId: d.subjectId || null, options: d.options.filter((o) => o.text.trim()) };
    try {
      if (question) await update({ id: question.id, ...body }).unwrap();
      else await create(body).unwrap();
      toast(question ? 'Question updated (past attempts are unaffected)' : 'Question added');
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{question ? 'Edit question' : 'Add question'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField select label="Section" value={d.section} onChange={(e) => setD({ ...d, section: e.target.value as Draft['section'] })}>
                <MenuItem value="TECHNICAL">Technical (professional)</MenuItem>
                <MenuItem value="GENERAL">General</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField select label="Subject" value={d.subjectId} onChange={(e) => setD({ ...d, subjectId: e.target.value })}>
                <MenuItem value="">—</MenuItem>
                {subjects.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.title}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField select label="Review status" value={d.reviewStatus} onChange={(e) => setD({ ...d, reviewStatus: e.target.value })}>
                <MenuItem value="DRAFT">Draft</MenuItem>
                <MenuItem value="REVIEWED">Reviewed (eligible for mocks)</MenuItem>
                <MenuItem value="REJECTED">Rejected</MenuItem>
              </TextField>
            </Grid>
          </Grid>
          <TextField label="Question" multiline minRows={2} value={d.stem} onChange={(e) => setD({ ...d, stem: e.target.value })} />
          <Typography variant="subtitle2">Options — select the single correct answer</Typography>
          {d.options.map((o, i) => (
            <Stack key={i} direction="row" spacing={1} alignItems="center">
              <Radio checked={o.isCorrect} onChange={() => setD({ ...d, options: d.options.map((x, j) => ({ ...x, isCorrect: i === j })) })} inputProps={{ 'aria-label': `Option ${String.fromCharCode(65 + i)} is correct` }} />
              <TextField label={`Option ${String.fromCharCode(65 + i)}`} value={o.text} onChange={(e) => setD({ ...d, options: d.options.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
              {d.options.length > 2 && (
                <IconButton aria-label="Remove option" onClick={() => setD({ ...d, options: d.options.filter((_, j) => j !== i).map((x, j, arr) => (arr.some((y) => y.isCorrect) ? x : { ...x, isCorrect: j === 0 })) })}>
                  <DeleteOutlineRounded />
                </IconButton>
              )}
            </Stack>
          ))}
          {d.options.length < 6 && (
            <Button size="small" startIcon={<AddRounded />} onClick={() => setD({ ...d, options: [...d.options, { text: '', isCorrect: false }] })} sx={{ alignSelf: 'flex-start' }}>
              Add option
            </Button>
          )}
          <TextField label="Explanation (shown after submission)" multiline minRows={2} value={d.explanation} onChange={(e) => setD({ ...d, explanation: e.target.value })} />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Source label" value={d.sourceLabel} onChange={(e) => setD({ ...d, sourceLabel: e.target.value })} helperText="Where it came from. Never label self-made items as official PYQs." />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TopicPicker value={d.topicId} onChange={(id) => setD({ ...d, topicId: id })} label="Topic (optional)" />
            </Grid>
          </Grid>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!valid || c.isLoading || u.isLoading} onClick={() => void save()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const SAMPLE = `{
  "schemaVersion": 1,
  "questions": [
    {
      "key": "my-q-1",
      "section": "TECHNICAL",
      "stem": "Which scheduling algorithm is non-preemptive by definition?",
      "options": ["Round Robin", "FCFS", "SRTF", "Preemptive priority"],
      "correctIndex": 1,
      "explanation": "FCFS runs each job to completion.",
      "sourceLabel": "My notes",
      "reviewStatus": "REVIEWED",
      "subjectKey": "exam-subject-02"
    }
  ]
}`;

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [run, r] = useImportQuestionsMutation();
  const toast = useToast();
  const payload = () => {
    try {
      setParseError(null);
      return JSON.parse(text);
    } catch (e) {
      setParseError(`Invalid JSON: ${(e as Error).message}`);
      return null;
    }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Import questions (JSON)</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Alert severity="info">
            Validated server-side. Duplicates (same text or key) are skipped. Use <code>subjectKey</code> like <code>exam-subject-01</code> to tag subjects. Preview first — nothing is written until you confirm.
          </Alert>
          <Stack direction="row" spacing={1}>
            <Button component="label" variant="outlined" startIcon={<UploadFileRounded />}>
              Choose file
              <input
                hidden
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void f.text().then((t) => (setText(t), setPreview(null)));
                }}
              />
            </Button>
            <Button onClick={() => (setText(SAMPLE), setPreview(null))}>Insert example</Button>
          </Stack>
          <TextField label="JSON" multiline minRows={10} maxRows={20} value={text} onChange={(e) => (setText(e.target.value), setPreview(null))} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} />
          {parseError && <Alert severity="error">{parseError}</Alert>}
          {r.error && (
            <Alert severity="error">
              {errorMessage(r.error)}
              {apiError(r.error)?.fieldErrors && (
                <Box component="ul" sx={{ m: 0, pl: 2 }}>
                  {Object.entries(apiError(r.error)!.fieldErrors!)
                    .slice(0, 8)
                    .map(([k, v]) => (
                      <li key={k}>
                        {k}: {v.join(', ')}
                      </li>
                    ))}
                </Box>
              )}
            </Alert>
          )}
          {preview && (
            <Alert severity="success">
              {String(preview.toCreate)} new questions ({String((preview.bySection as Record<string, number>).TECHNICAL)} technical, {String((preview.bySection as Record<string, number>).GENERAL)} general) · {String(preview.duplicates)} duplicates skipped.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        {!preview ? (
          <Button
            variant="outlined"
            disabled={!text.trim() || r.isLoading}
            onClick={() => {
              const p = payload();
              if (p) void run({ preview: true, payload: p }).unwrap().then(setPreview).catch(() => undefined);
            }}
          >
            Preview
          </Button>
        ) : (
          <Button
            variant="contained"
            disabled={r.isLoading || !Number(preview.toCreate)}
            onClick={() => {
              const p = payload();
              if (p)
                void run({ preview: false, payload: p })
                  .unwrap()
                  .then((x) => {
                    toast(`Imported ${String(x.created)} questions`);
                    setText('');
                    setPreview(null);
                    onClose();
                  });
            }}
          >
            Import
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

export function QuestionBank({ subjects }: { subjects: Subject[] }) {
  const [filters, setFilters] = useState({ section: '', reviewStatus: '', subjectId: '', q: '', page: 1 });
  const q = useQuestionsQuery({ ...filters, pageSize: 25 });
  const stats = useQuestionStatsQuery();
  const [bulk] = useBulkReviewMutation();
  const [remove] = useDeleteQuestionMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<Question | null>(null);
  const [dialog, setDialog] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const items = q.data?.items ?? [];
  const s = stats.data;
  const set = (k: string, v: string) => setFilters((f) => ({ ...f, [k]: v, page: 1 }));

  return (
    <Box>
      {s && (
        <Alert severity={s.fullMockReady ? 'success' : 'warning'} sx={{ mb: 2 }}>
          Reviewed questions: <strong>{s.technical.reviewed}</strong> technical / <strong>{s.general.reviewed}</strong> general. A full mock needs {s.fullMockRequirement.technical} + {s.fullMockRequirement.general} reviewed.{' '}
          {s.fullMockReady ? 'You can generate full mocks.' : `Drafts waiting for your review: ${s.technical.draft + s.general.draft}. Review them (select → Mark reviewed) to unlock full mocks.`}
        </Alert>
      )}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ mb: 2 }}>
        <TextField placeholder="Search question text…" value={filters.q} onChange={(e) => set('q', e.target.value)} sx={{ maxWidth: { md: 280 } }} slotProps={{ htmlInput: { 'aria-label': 'Search questions' } }} />
        <TextField select label="Section" value={filters.section} onChange={(e) => set('section', e.target.value)} sx={{ maxWidth: { md: 160 } }}>
          <MenuItem value="">All</MenuItem>
          <MenuItem value="TECHNICAL">Technical</MenuItem>
          <MenuItem value="GENERAL">General</MenuItem>
        </TextField>
        <TextField select label="Status" value={filters.reviewStatus} onChange={(e) => set('reviewStatus', e.target.value)} sx={{ maxWidth: { md: 160 } }}>
          <MenuItem value="">All</MenuItem>
          <MenuItem value="DRAFT">Draft</MenuItem>
          <MenuItem value="REVIEWED">Reviewed</MenuItem>
          <MenuItem value="REJECTED">Rejected</MenuItem>
        </TextField>
        <TextField select label="Subject" value={filters.subjectId} onChange={(e) => set('subjectId', e.target.value)} sx={{ maxWidth: { md: 240 } }}>
          <MenuItem value="">All</MenuItem>
          {subjects.map((x) => (
            <MenuItem key={x.id} value={x.id}>
              {x.title}
            </MenuItem>
          ))}
        </TextField>
        <Box sx={{ flex: 1 }} />
        <Button variant="outlined" startIcon={<UploadFileRounded />} onClick={() => setImportOpen(true)}>
          Import
        </Button>
        <Button variant="contained" startIcon={<AddRounded />} onClick={() => (setEditing(null), setDialog(true))}>
          Add
        </Button>
      </Stack>
      {selected.length > 0 && (
        <Paper sx={{ p: 1, mb: 1.5, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="body2" sx={{ px: 1 }}>
            {selected.length} selected
          </Typography>
          <Button size="small" startIcon={<DoneAllRounded />} variant="contained" color="success" onClick={() => bulk({ ids: selected, reviewStatus: 'REVIEWED' }).unwrap().then((x) => (toast(`${x.updated} marked reviewed`), setSelected([])))}>
            Mark reviewed
          </Button>
          <Button size="small" onClick={() => bulk({ ids: selected, reviewStatus: 'DRAFT' }).then(() => setSelected([]))}>
            Back to draft
          </Button>
          <Button size="small" color="error" onClick={() => bulk({ ids: selected, reviewStatus: 'REJECTED' }).then(() => setSelected([]))}>
            Reject
          </Button>
          <Button size="small" onClick={() => setSelected([])}>
            Clear
          </Button>
        </Paper>
      )}
      {q.isLoading ? (
        <LoadingList rows={6} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : items.length === 0 ? (
        <EmptyState title="No questions match" description="Add questions manually, import JSON, or re-import the starter set from Settings → Data." />
      ) : (
        <Stack spacing={1}>
          <FormControlLabel
            sx={{ ml: 0 }}
            control={<Checkbox checked={items.every((i) => selected.includes(i.id))} indeterminate={selected.length > 0 && !items.every((i) => selected.includes(i.id))} onChange={(e) => setSelected(e.target.checked ? [...new Set([...selected, ...items.map((i) => i.id)])] : selected.filter((x) => !items.some((i) => i.id === x)))} />}
            label="Select page"
          />
          {items.map((x) => (
            <Paper key={x.id} sx={{ p: 1.5 }}>
              <Stack direction="row" spacing={1} alignItems="flex-start">
                <Checkbox checked={selected.includes(x.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, x.id] : selected.filter((y) => y !== x.id))} inputProps={{ 'aria-label': 'Select question' }} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} sx={{ mb: 0.5 }} flexWrap="wrap" useFlexGap>
                    <StatusChip value={x.reviewStatus} />
                    <Chip size="small" label={x.section.toLowerCase()} />
                    {(x.subject ?? x.topic?.subject) && <Chip size="small" variant="outlined" label={(x.subject ?? x.topic?.subject)!.title} />}
                    <Chip size="small" variant="outlined" label={x.sourceLabel} title={`Provenance: ${x.provenance}`} />
                  </Stack>
                  <Typography sx={{ fontWeight: 600, whiteSpace: 'pre-wrap' }}>{x.stem}</Typography>
                  <Box component="ol" type="A" sx={{ m: 0, mt: 0.5, pl: 3 }}>
                    {x.options.map((o) => (
                      <Typography component="li" key={o.id} variant="body2" sx={{ color: reveal[x.id] && o.isCorrect ? 'success.main' : 'text.secondary', fontWeight: reveal[x.id] && o.isCorrect ? 700 : 400 }}>
                        {o.text} {reveal[x.id] && o.isCorrect && <CheckCircleRounded sx={{ fontSize: 14, verticalAlign: 'middle' }} />}
                      </Typography>
                    ))}
                  </Box>
                  {reveal[x.id] && x.explanation && (
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      <strong>Why:</strong> {x.explanation}
                    </Typography>
                  )}
                </Box>
                <Stack>
                  <Button size="small" onClick={() => setReveal({ ...reveal, [x.id]: !reveal[x.id] })}>
                    {reveal[x.id] ? 'Hide' : 'Answer'}
                  </Button>
                  <Tooltip title="Edit">
                    <IconButton size="small" aria-label="Edit question" onClick={() => (setEditing(x), setDialog(true))}>
                      <EditRounded fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Archive">
                    <IconButton size="small" aria-label="Archive question" onClick={async () => (await confirm({ title: 'Archive this question?', description: 'It will no longer be used in new tests. Past attempts keep their snapshot.', confirmLabel: 'Archive' })) && remove({ id: x.id })}>
                      <DeleteOutlineRounded fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Stack>
              </Stack>
            </Paper>
          ))}
          {q.data && q.data.meta.total > 25 && <Pagination sx={{ alignSelf: 'center', mt: 1 }} count={Math.ceil(q.data.meta.total / 25)} page={filters.page} onChange={(_, p) => setFilters((f) => ({ ...f, page: p }))} />}
        </Stack>
      )}
      <QuestionDialog open={dialog} onClose={() => setDialog(false)} question={editing} subjects={subjects} />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </Box>
  );
}
