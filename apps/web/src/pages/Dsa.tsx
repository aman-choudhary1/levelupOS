import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  Link,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import DataObjectRounded from '@mui/icons-material/DataObjectRounded';
import { useNavigate } from 'react-router-dom';
import {
  useDeleteDsaProblemMutation,
  useDsaProblemQuery,
  useDsaProblemsQuery,
  useDsaStatsQuery,
  useLogDsaAttemptMutation,
  useStartSessionMutation,
  useUpdateDsaProblemMutation,
} from '../api/endpoints';
import type { DsaProblem } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, ErrorState, LoadingList, PageHeader, QueryState, SectionCard, StatCard, StatusChip, useConfirm, useToast } from '../components/ui';
import { MarkdownEditor } from '../components/Markdown';
import { RoadmapWorkspace } from '../components/RoadmapWorkspace';
import { RoadmapHeader } from '../components/RoadmapHeader';
import { ChecklistPanel } from '../components/ChecklistPanel';
import { PlaylistsPanel } from '../components/PlaylistsPanel';
import { MistakesPanel } from '../components/exam/MistakesPanel';
import { TopicPicker } from '../components/TopicPicker';
import { Chart } from '../components/Chart';
import { useRoadmapByKind } from '../lib/useQueries';
import { fmtDate, fmtDateTime, relativeDay, todayIso } from '../lib/format';
import { openQuickAdd, useAppDispatch } from '../store';
import { CODE_LANGUAGES } from '../components/CodeBlock';
import { SheetTracker } from '../components/dsa/SheetTracker';
import { ImportSheetDialog } from '../components/dsa/ImportSheetDialog';
import UploadFileRounded from '@mui/icons-material/UploadFileRounded';

const CodeBlock = lazy(() => import('../components/CodeBlock'));

function ProblemDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useDsaProblemQuery(id ?? '', { skip: !id });
  const [update, u] = useUpdateDsaProblemMutation();
  const [remove] = useDeleteDsaProblemMutation();
  const [log, l] = useLogDsaAttemptMutation();
  const [startSession] = useStartSessionMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [f, setF] = useState<Partial<DsaProblem>>({});
  const [editCode, setEditCode] = useState(false);
  const [attemptOpen, setAttemptOpen] = useState(false);
  const [att, setAtt] = useState({ result: 'SOLVED', durationMinutes: '', usedHint: false, notes: '' });
  const p = q.data;
  useEffect(() => {
    if (p) setF({ ...p });
    setEditCode(false);
  }, [p]);
  const dirty = p && JSON.stringify({ ...p, ...f }) !== JSON.stringify(p);
  const save = async () => {
    if (!p) return;
    try {
      const { title, url, difficulty, patterns, topicId, intuition, bruteForce, optimal, code, language, timeComplexity, spaceComplexity, mistakes, notes, status } = f;
      await update({ id: p.id, title, url: url ?? '', difficulty, patterns, topicId, intuition, bruteForce, optimal, code, language, timeComplexity, spaceComplexity, mistakes, notes, status }).unwrap();
      toast('Saved');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  return (
    <Drawer anchor="right" open={Boolean(id)} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: '100%', sm: 640, lg: 820 } } } }}>
      {!p ? (
        <Box sx={{ p: 3 }}>{q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <LoadingList rows={10} />}</Box>
      ) : (
        <Box sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ mb: 2 }}>
            <Box sx={{ flex: 1 }}>
              <TextField variant="standard" value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} slotProps={{ input: { sx: { fontSize: 22, fontWeight: 700 } }, htmlInput: { 'aria-label': 'Problem title' } }} />
              <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                <StatusChip value={p.difficulty} />
                <StatusChip value={p.status} />
                {p.platform && <Chip size="small" label={p.platform} />}
                {p.url && (
                  <Link href={p.url} target="_blank" rel="noopener noreferrer" sx={{ fontSize: 14 }}>
                    Open problem <OpenInNewRounded sx={{ fontSize: 13 }} />
                  </Link>
                )}
                {(p.links ?? []).map((l, i) => (
                  <Link key={l} href={l} target="_blank" rel="noopener noreferrer" sx={{ fontSize: 14 }}>
                    Link {i + 2} <OpenInNewRounded sx={{ fontSize: 13 }} />
                  </Link>
                ))}
                {p.sheetSection && <Chip size="small" variant="outlined" label={`Sheet: ${p.sheetSection}`} />}
              </Stack>
            </Box>
            <IconButton aria-label="Close" onClick={onClose}>
              <CloseRounded />
            </IconButton>
          </Stack>
          <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
            <Button variant="contained" onClick={() => (setAtt({ result: 'SOLVED', durationMinutes: '', usedHint: false, notes: '' }), setAttemptOpen(true))}>
              Log attempt
            </Button>
            <Button
              variant="outlined"
              startIcon={<PlayArrowRounded />}
              onClick={() =>
                startSession({ kind: 'FOCUS', dsaProblemId: p.id, label: p.title, category: 'PRACTICE' })
                  .unwrap()
                  .then(() => navigate('/focus'))
                  .catch((e) => toast(errorMessage(e), 'error'))
              }
            >
              Timer
            </Button>
            <Button variant="contained" color="success" disabled={!dirty || u.isLoading} onClick={() => void save()}>
              Save changes
            </Button>
          </Stack>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 8 }}>
              <TextField label="URL" value={f.url ?? ''} onChange={(e) => setF({ ...f, url: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField select label="Difficulty" value={f.difficulty ?? 'MEDIUM'} onChange={(e) => setF({ ...f, difficulty: e.target.value as DsaProblem['difficulty'] })}>
                {['EASY', 'MEDIUM', 'HARD'].map((d) => (
                  <MenuItem key={d} value={d}>
                    {d.toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField select label="Status" value={f.status ?? 'NOT_STARTED'} onChange={(e) => setF({ ...f, status: e.target.value as DsaProblem['status'] })}>
                {['NOT_STARTED', 'ATTEMPTED', 'SOLVED', 'MASTERED'].map((d) => (
                  <MenuItem key={d} value={d}>
                    {d.replace('_', ' ').toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }}>
              <Autocomplete multiple freeSolo options={[]} value={f.patterns ?? []} onChange={(_, v) => setF({ ...f, patterns: v as string[] })} renderInput={(params) => <TextField {...params} label="Patterns" placeholder="Type and press Enter" />} />
            </Grid>
            <Grid size={12}>
              <TopicPicker value={f.topicId ?? null} onChange={(t) => setF({ ...f, topicId: t })} label="DSA roadmap topic" />
            </Grid>
            <Grid size={6}>
              <TextField label="Time complexity" value={f.timeComplexity ?? ''} onChange={(e) => setF({ ...f, timeComplexity: e.target.value })} placeholder="O(n log n)" />
            </Grid>
            <Grid size={6}>
              <TextField label="Space complexity" value={f.spaceComplexity ?? ''} onChange={(e) => setF({ ...f, spaceComplexity: e.target.value })} placeholder="O(n)" />
            </Grid>
          </Grid>
          <Divider sx={{ my: 2 }} />
          <Typography variant="h4" sx={{ mb: 1 }}>
            Intuition
          </Typography>
          <TextField multiline minRows={2} value={f.intuition ?? ''} onChange={(e) => setF({ ...f, intuition: e.target.value })} placeholder="Key insight in one or two sentences" />
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField label="Brute force" multiline minRows={3} value={f.bruteForce ?? ''} onChange={(e) => setF({ ...f, bruteForce: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField label="Optimal approach" multiline minRows={3} value={f.optimal ?? ''} onChange={(e) => setF({ ...f, optimal: e.target.value })} />
            </Grid>
          </Grid>
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 2, mb: 1 }}>
            <Typography variant="h4">Solution code</Typography>
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField select size="small" value={f.language ?? 'python'} onChange={(e) => setF({ ...f, language: e.target.value })} sx={{ width: 140 }} slotProps={{ htmlInput: { 'aria-label': 'Language' } }}>
                {CODE_LANGUAGES.map((l) => (
                  <MenuItem key={l} value={l}>
                    {l}
                  </MenuItem>
                ))}
              </TextField>
              <Button size="small" onClick={() => setEditCode(!editCode)}>
                {editCode ? 'Preview' : 'Edit'}
              </Button>
            </Stack>
          </Stack>
          {editCode || !f.code ? (
            <TextField
              multiline
              minRows={10}
              value={f.code ?? ''}
              onChange={(e) => setF({ ...f, code: e.target.value })}
              placeholder="Paste or write your solution"
              slotProps={{ input: { sx: { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 13 } }, htmlInput: { 'aria-label': 'Solution code', spellCheck: false } }}
            />
          ) : (
            <Suspense fallback={<Skeleton variant="rounded" height={160} />}>
              <CodeBlock code={f.code} language={f.language ?? 'python'} />
            </Suspense>
          )}
          <Typography variant="h4" sx={{ mt: 2, mb: 1 }}>
            Mistakes & edge cases
          </Typography>
          <TextField multiline minRows={2} value={f.mistakes ?? ''} onChange={(e) => setF({ ...f, mistakes: e.target.value })} placeholder="Off-by-one? Empty input? Overflow?" />
          <Typography variant="h4" sx={{ mt: 2, mb: 1 }}>
            Notes (Markdown)
          </Typography>
          <MarkdownEditor value={f.notes ?? ''} onChange={(v) => setF({ ...f, notes: v })} minRows={4} label="Notes" />
          <Divider sx={{ my: 2 }} />
          <Typography variant="h4" sx={{ mb: 1 }}>
            Attempts
          </Typography>
          {(p.attempts ?? []).length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No attempts logged yet.
            </Typography>
          ) : (
            <List dense disablePadding>
              {p.attempts!.map((a) => (
                <ListItem key={a.id} disableGutters>
                  <StatusChip value={a.result === 'SOLVED' ? 'SOLVED' : a.result === 'PARTIAL' ? 'ATTEMPTED' : 'FAILED'} label={a.result.toLowerCase()} sx={{ mr: 1 }} />
                  <ListItemText primary={fmtDateTime(a.attemptedAt)} secondary={[a.durationSeconds && `${Math.round(a.durationSeconds / 60)} min`, a.usedHint && 'used hint', a.notes].filter(Boolean).join(' · ')} />
                </ListItem>
              ))}
            </List>
          )}
          {(p.revisions ?? []).length > 0 && (
            <>
              <Typography variant="h4" sx={{ mt: 2, mb: 1 }}>
                Revision schedule
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {p.revisions!.map((r) => (
                  <Chip key={r.id} size="small" color={r.completedAt ? 'success' : 'default'} variant={r.completedAt ? 'filled' : 'outlined'} label={fmtDate(r.dueDate, true)} />
                ))}
              </Stack>
            </>
          )}
          <Divider sx={{ my: 2 }} />
          <Button
            color="error"
            onClick={async () => {
              if (await confirm({ title: 'Archive this problem?', description: 'It disappears from lists and stats. Attempts are kept.', confirmLabel: 'Archive' })) {
                await remove({ id: p.id });
                onClose();
              }
            }}
          >
            Archive problem
          </Button>
          <Dialog open={attemptOpen} onClose={() => setAttemptOpen(false)} fullWidth maxWidth="xs">
            <DialogTitle>Log attempt</DialogTitle>
            <DialogContent>
              <Stack spacing={2} sx={{ pt: 1 }}>
                <TextField select label="Result" value={att.result} onChange={(e) => setAtt({ ...att, result: e.target.value })}>
                  <MenuItem value="SOLVED">Solved</MenuItem>
                  <MenuItem value="PARTIAL">Partially solved</MenuItem>
                  <MenuItem value="FAILED">Could not solve</MenuItem>
                </TextField>
                <TextField type="number" label="Minutes taken" value={att.durationMinutes} onChange={(e) => setAtt({ ...att, durationMinutes: e.target.value })} />
                <FormControlLabel control={<Switch checked={att.usedHint} onChange={(e) => setAtt({ ...att, usedHint: e.target.checked })} />} label="Used a hint / editorial" />
                <TextField label={att.result === 'FAILED' ? 'What blocked you? (added to mistake notebook)' : 'Notes'} multiline minRows={2} value={att.notes} onChange={(e) => setAtt({ ...att, notes: e.target.value })} />
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setAttemptOpen(false)}>Cancel</Button>
              <Button
                variant="contained"
                disabled={l.isLoading}
                onClick={() =>
                  log({ id: p.id, result: att.result, durationMinutes: att.durationMinutes ? Number(att.durationMinutes) : null, usedHint: att.usedHint, notes: att.notes || null })
                    .unwrap()
                    .then(() => {
                      toast(att.result === 'SOLVED' ? 'Solved! First review scheduled for tomorrow' : 'Attempt logged');
                      setAttemptOpen(false);
                    })
                    .catch((e) => toast(errorMessage(e), 'error'))
                }
              >
                Save
              </Button>
            </DialogActions>
          </Dialog>
        </Box>
      )}
    </Drawer>
  );
}

function ProblemsTab({ onOpen }: { onOpen: (id: string) => void }) {
  const [importOpen, setImportOpen] = useState(false);
  const [filters, setFilters] = useState({ q: '', difficulty: '', status: '', pattern: '' });
  const q = useDsaProblemsQuery({ q: filters.q || undefined, difficulty: filters.difficulty || undefined, status: filters.status || undefined, pattern: filters.pattern || undefined });
  const stats = useDsaStatsQuery();
  const dispatch = useAppDispatch();
  const today = todayIso();
  const s = stats.data as { total: number; solved: number; mastered: number; attempted: number; attempts: number; byDifficulty: { difficulty: string; total: number; solved: number }[]; byPattern: { pattern: string; total: number; solved: number }[] } | undefined;
  const patterns = useMemo(() => s?.byPattern.map((p) => p.pattern) ?? [], [s]);
  const option = useMemo(
    () =>
      s && {
        tooltip: { trigger: 'axis' },
        legend: { data: ['Solved', 'Remaining'] },
        xAxis: { type: 'category', data: s.byDifficulty.map((d) => d.difficulty.toLowerCase()) },
        yAxis: { type: 'value', minInterval: 1 },
        series: [
          { name: 'Solved', type: 'bar', stack: 't', data: s.byDifficulty.map((d) => d.solved), itemStyle: { color: '#14B8A6' } },
          { name: 'Remaining', type: 'bar', stack: 't', data: s.byDifficulty.map((d) => d.total - d.solved), itemStyle: { color: 'rgba(148,163,184,0.35)', borderRadius: [6, 6, 0, 0] } },
        ],
      },
    [s],
  );
  return (
    <Box>
      {s && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid size={{ xs: 12, md: 7 }}>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <StatCard label="Solved" value={`${s.solved}/${s.total}`} progress={s.total ? (s.solved / s.total) * 100 : 0} color="success" />
              <StatCard label="Mastered" value={s.mastered} hint="after spaced reviews" color="primary" />
              <StatCard label="Attempted" value={s.attempted} hint="not yet solved" color="warning" />
              <StatCard label="Attempts logged" value={s.attempts} color="info" />
            </Box>
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <SectionCard title="By difficulty">{option && <Chart option={option} height={170} summary={`Solved by difficulty: ${s.byDifficulty.map((d) => `${d.difficulty} ${d.solved}/${d.total}`).join(', ')}`} />}</SectionCard>
          </Grid>
        </Grid>
      )}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ mb: 2 }}>
        <TextField
          placeholder="Search problems or patterns…"
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          sx={{ maxWidth: { md: 300 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search problems' } }}
        />
        <TextField select label="Difficulty" value={filters.difficulty} onChange={(e) => setFilters({ ...filters, difficulty: e.target.value })} sx={{ maxWidth: { md: 150 } }}>
          <MenuItem value="">All</MenuItem>
          {['EASY', 'MEDIUM', 'HARD'].map((d) => (
            <MenuItem key={d} value={d}>
              {d.toLowerCase()}
            </MenuItem>
          ))}
        </TextField>
        <TextField select label="Status" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} sx={{ maxWidth: { md: 160 } }}>
          <MenuItem value="">All</MenuItem>
          {['NOT_STARTED', 'ATTEMPTED', 'SOLVED', 'MASTERED'].map((d) => (
            <MenuItem key={d} value={d}>
              {d.replace('_', ' ').toLowerCase()}
            </MenuItem>
          ))}
        </TextField>
        <TextField select label="Pattern" value={filters.pattern} onChange={(e) => setFilters({ ...filters, pattern: e.target.value })} sx={{ maxWidth: { md: 200 } }}>
          <MenuItem value="">All</MenuItem>
          {patterns.map((d) => (
            <MenuItem key={d} value={d}>
              {d}
            </MenuItem>
          ))}
        </TextField>
        <Box sx={{ flex: 1 }} />
        <Button variant="outlined" startIcon={<UploadFileRounded />} onClick={() => setImportOpen(true)}>
          Import sheet
        </Button>
        <Button variant="contained" startIcon={<AddRounded />} onClick={() => dispatch(openQuickAdd('problem'))}>
          Add problem
        </Button>
      </Stack>
      <QueryState q={q} empty={<EmptyState icon={<DataObjectRounded />} title="No problems match" description="Add problems from LeetCode, GFG, Codeforces and more." />}>
        {(list) => (
          <Paper sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Problem</TableCell>
                  <TableCell>Difficulty</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>Patterns</TableCell>
                  <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>Complexity</TableCell>
                  <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' } }}>Next review</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {list.map((p) => (
                  <TableRow key={p.id} hover sx={{ cursor: 'pointer' }} onClick={() => onOpen(p.id)}>
                    <TableCell>
                      <Typography sx={{ fontWeight: 600 }}>{p.title}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {[p.platform, p.topic?.title, p.lastAttempt && `last ${relativeDay(p.lastAttempt.attemptedAt.slice(0, 10), today)}`].filter(Boolean).join(' · ')}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <StatusChip value={p.difficulty} />
                    </TableCell>
                    <TableCell>
                      <StatusChip value={p.status} />
                    </TableCell>
                    <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {p.patterns.map((x) => (
                          <Chip key={x} size="small" variant="outlined" label={x} sx={{ height: 20 }} />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' }, fontFamily: 'monospace', fontSize: 12 }}>{[p.timeComplexity, p.spaceComplexity].filter(Boolean).join(' / ') || '—'}</TableCell>
                    <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' } }}>{p.nextRevision ? relativeDay(p.nextRevision.dueDate, today) : '—'}</TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      {p.url && (
                        <Tooltip title={`Open on ${p.platform ?? 'site'}`}>
                          <IconButton size="small" href={p.url} target="_blank" rel="noopener noreferrer" aria-label="Open problem">
                            <OpenInNewRounded fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
        )}
      </QueryState>
      <ImportSheetDialog open={importOpen} onClose={() => setImportOpen(false)} />
      {s && s.byPattern.length > 0 && (
        <SectionCard title="Pattern coverage" sx={{ mt: 2 }}>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {s.byPattern.map((p) => (
              <Chip key={p.pattern} label={`${p.pattern} ${p.solved}/${p.total}`} color={p.solved === p.total ? 'success' : p.solved ? 'primary' : 'default'} variant={p.solved ? 'filled' : 'outlined'} onClick={() => setFilters({ ...filters, pattern: p.pattern })} />
            ))}
          </Stack>
        </SectionCard>
      )}
    </Box>
  );
}

export default function DsaPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'sheet';
  const openId = params.get('open');
  const setOpen = (id: string | null) =>
    setParams((prev) => {
      const n = new URLSearchParams(prev);
      if (id) n.set('open', id);
      else n.delete('open');
      return n;
    });
  const { detail, id } = useRoadmapByKind('DSA');
  return (
    <Box>
      <PageHeader eyebrow="Data structures & algorithms" title="DSA" subtitle="Track problems with brute-force and optimal solutions, complexity, code, attempts and spaced reviews. Solving a problem schedules reviews automatically." />
      <Tabs value={tab} onChange={(_, v) => setParams({ tab: v })} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
        <Tab value="sheet" label="My sheet" />
        <Tab value="problems" label="All problems" />
        <Tab value="roadmap" label="Topic roadmap" />
        <Tab value="playlists" label="YouTube playlists" />
        <Tab value="mistakes" label="Mistakes" />
        <Tab value="interview" label="Interview routine" />
      </Tabs>
      {tab === 'sheet' && <SheetTracker onOpen={setOpen} onShowTable={() => setParams({ tab: 'problems' })} />}
      {tab === 'problems' && <ProblemsTab onOpen={setOpen} />}
      <ProblemDrawer id={openId} onClose={() => setOpen(null)} />
      {tab === 'roadmap' &&
        (id && detail.data ? (
          <>
            <RoadmapHeader rm={detail.data} />
            <RoadmapWorkspace roadmapId={id} />
          </>
        ) : (
          <LoadingList />
        ))}
      {tab === 'playlists' && (id ? <PlaylistsPanel roadmapId={id} compactHeader /> : <LoadingList />)}
      {tab === 'mistakes' && <MistakesPanel source="DSA" />}
      {tab === 'interview' && <ChecklistPanel scope="dsa-interview" createTitle="Coding interview routine" />}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
        Markdown notes support code fences — e.g. ```python — with syntax highlighting.
      </Typography>
    </Box>
  );
}
