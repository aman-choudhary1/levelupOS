import { useEffect, useMemo, useState } from 'react';
import { alpha, Box, Button, Card, Checkbox, Chip, Collapse, IconButton, InputAdornment, LinearProgress, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography, useTheme } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import UploadFileRounded from '@mui/icons-material/UploadFileRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import TableRowsRounded from '@mui/icons-material/TableRowsRounded';
import { useNavigate } from 'react-router-dom';
import { useDsaProblemsQuery, useStartSessionMutation, useUpdateDsaProblemMutation } from '../../api/endpoints';
import type { DsaProblem } from '../../api/types';
import { errorMessage } from '../../api/base';
import { EmptyState, LoadingList, StatusChip, useToast } from '../ui';
import { relativeDay, todayIso } from '../../lib/format';
import { ImportSheetDialog } from './ImportSheetDialog';

const isSolved = (p: DsaProblem) => p.status === 'SOLVED' || p.status === 'MASTERED';
const DIFF_SHORT = { EASY: 'E', MEDIUM: 'M', HARD: 'H' } as const;
type Show = 'all' | 'todo' | 'done' | 'due';

function linkLabel(url: string, i: number) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    const name = h.includes('leetcode') ? 'LeetCode' : h.includes('geeksforgeeks') ? 'GFG' : h.includes('youtube') || h.includes('youtu.be') ? 'Video' : h.includes('codingninjas') || h.includes('naukri') ? 'Code360' : h.includes('interviewbit') ? 'IB' : h.split('.')[0]!;
    return i === 0 ? name : `${name} ${i + 1}`;
  } catch {
    return `Link ${i + 1}`;
  }
}

/** Solved in the app — the importer stamps sheet "Done" rows with solvedAt === importedAt. */
const solvedInApp = (p: DsaProblem) => Boolean(p.solvedAt) && p.solvedAt !== p.importedAt;

function Ring({ value, size = 92 }: { value: number; size?: number }) {
  const t = useTheme();
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }} role="img" aria-label={`${Math.round(value)}% solved`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={alpha(t.palette.text.primary, 0.08)} strokeWidth={8} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={t.palette.success.main} strokeWidth={8} strokeLinecap="round" strokeDasharray={`${(c * value) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <Typography sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 20 }}>{Math.round(value)}%</Typography>
    </Box>
  );
}

function LinkButtons({ p }: { p: DsaProblem }) {
  const urls = [p.url, ...(p.links ?? [])].filter((u): u is string => Boolean(u));
  return (
    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap onClick={(e) => e.stopPropagation()}>
      {urls.map((u, i) => (
        <Chip key={u} size="small" component="a" href={u} target="_blank" rel="noopener noreferrer" clickable label={linkLabel(u, i)} icon={<OpenInNewRounded sx={{ fontSize: '13px !important' }} />} variant="outlined" sx={{ height: 22, fontSize: 12 }} />
      ))}
    </Stack>
  );
}

export function SheetTracker({ onOpen, onShowTable }: { onOpen: (id: string) => void; onShowTable: () => void }) {
  const q = useDsaProblemsQuery();
  const [update] = useUpdateDsaProblemMutation();
  const [startSession] = useStartSessionMutation();
  const navigate = useNavigate();
  const toast = useToast();
  const theme = useTheme();
  const today = todayIso();
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [diff, setDiff] = useState<string[]>([]);
  const [openSections, setOpenSections] = useState<Set<string> | null>(null);
  // Checkbox ticks show instantly; the server copy replaces them on refetch.
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  useEffect(() => setOptimistic({}), [q.data]);

  const all = useMemo(() => q.data ?? [], [q.data]);
  const data = useMemo(() => {
    const sheet = all.filter((p) => p.sheetOrder !== null).sort((a, b) => a.sheetOrder! - b.sheetOrder!);
    const extra = all.filter((p) => p.sheetOrder === null);
    const groups = new Map<string, DsaProblem[]>();
    for (const p of [...sheet, ...extra]) {
      const key = p.sheetOrder === null ? 'Added in the app' : (p.sheetSection ?? 'Other');
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    const weekAgo = Date.now() - 7 * 864e5;
    const due = all.filter((p) => p.nextRevision && p.nextRevision.dueDate.slice(0, 10) <= today);
    return {
      groups: [...groups.entries()].map(([name, list]) => ({ name, list, solved: list.filter(isSolved).length })),
      total: all.length,
      solved: all.filter(isSolved).length,
      mastered: all.filter((p) => p.status === 'MASTERED').length,
      week: all.filter((p) => solvedInApp(p) && Date.parse(p.solvedAt!) >= weekAgo).length,
      due,
      next: all.find((p) => p.status === 'ATTEMPTED') ?? [...sheet, ...extra].find((p) => !isSolved(p)),
      byDiff: (['EASY', 'MEDIUM', 'HARD'] as const).map((d) => ({ d, total: all.filter((p) => p.difficulty === d).length, solved: all.filter((p) => p.difficulty === d && isSolved(p)).length })),
      hasSheet: sheet.length > 0,
    };
  }, [all, today]);

  const match = (p: DsaProblem) => {
    if (search && !`${p.title} ${p.sheetSection ?? ''} ${p.patterns.join(' ')}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (diff.length && !diff.includes(p.difficulty)) return false;
    if (show === 'todo') return !isSolved(p);
    if (show === 'done') return isSolved(p);
    if (show === 'due') return Boolean(p.nextRevision && p.nextRevision.dueDate.slice(0, 10) <= today);
    return true;
  };
  const filtering = Boolean(search || diff.length || show !== 'all');
  // By default open the section you are working on.
  const opened = openSections ?? new Set(data.next ? [data.groups.find((g) => g.list.includes(data.next!))?.name ?? ''] : []);
  const toggleSection = (name: string) => {
    const s = new Set(opened);
    if (s.has(name)) s.delete(name);
    else s.add(name);
    setOpenSections(s);
  };

  const setDone = (p: DsaProblem, done: boolean) => {
    setOptimistic((o) => ({ ...o, [p.id]: done }));
    return update({ id: p.id, status: done ? 'SOLVED' : p.lastAttempt ? 'ATTEMPTED' : 'NOT_STARTED' })
      .unwrap()
      .then(() => toast(done ? `✓ ${p.title} — first review tomorrow` : `${p.title} marked not done`))
      .catch((e) => {
        setOptimistic(({ [p.id]: _drop, ...o }) => o);
        toast(errorMessage(e), 'error');
      });
  };
  const timer = (p: DsaProblem) =>
    startSession({ kind: 'FOCUS', dsaProblemId: p.id, label: p.title, category: 'PRACTICE' })
      .unwrap()
      .then(() => navigate('/focus'))
      .catch((e) => toast(errorMessage(e), 'error'));

  if (q.isLoading) return <LoadingList rows={8} />;
  const dialog = <ImportSheetDialog open={importOpen} onClose={() => setImportOpen(false)} />;
  if (!data.hasSheet)
    return (
      <Card sx={{ p: 2 }}>
        <EmptyState
          icon={<UploadFileRounded />}
          title="Bring your DSA sheet"
          description="Upload the Excel sheet you follow (Pattern · Question · Link 1–3). Sections, difficulty, links and your “Done” marks are imported, and the sheet becomes your DSA question list."
          action={
            <Stack direction="row" spacing={1}>
              <Button variant="contained" startIcon={<UploadFileRounded />} onClick={() => setImportOpen(true)}>
                Import sheet
              </Button>
              {data.total > 0 && <Button onClick={onShowTable}>See {data.total} existing problems</Button>}
            </Stack>
          }
        />
        {dialog}
      </Card>
    );

  const pct = data.total ? (data.solved / data.total) * 100 : 0;
  const color = (p: DsaProblem) => (p.status === 'MASTERED' ? theme.palette.primary.main : isSolved(p) ? theme.palette.success.main : p.status === 'ATTEMPTED' ? theme.palette.warning.main : alpha(theme.palette.text.primary, 0.12));

  return (
    <Box>
      {/* Overview */}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1.1fr 1fr' }, mb: 2 }}>
        <Card sx={{ p: 2 }}>
          <Stack direction="row" spacing={2.5} alignItems="center">
            <Ring value={pct} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h3" sx={{ fontWeight: 800 }} data-testid="sheet-progress">
                {data.solved}
                <Typography component="span" color="text.secondary" sx={{ fontSize: 18, fontWeight: 600 }}>
                  {' '}
                  / {data.total} solved
                </Typography>
              </Typography>
              <Stack direction="row" spacing={2} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
                {data.byDiff.map(({ d, total, solved }) =>
                  total ? (
                    <Box key={d} sx={{ minWidth: 90 }}>
                      <Typography variant="caption" color="text.secondary">
                        {d.toLowerCase()} {solved}/{total}
                      </Typography>
                      <LinearProgress variant="determinate" value={(solved / total) * 100} color={d === 'EASY' ? 'success' : d === 'MEDIUM' ? 'warning' : 'error'} sx={{ height: 5, borderRadius: 3 }} />
                    </Box>
                  ) : null,
                )}
              </Stack>
              <Stack direction="row" spacing={1} sx={{ mt: 1.25 }} flexWrap="wrap" useFlexGap>
                <Chip size="small" color="success" variant="outlined" label={`${data.week} solved this week`} />
                <Chip size="small" color="primary" variant="outlined" label={`${data.mastered} mastered`} />
                <Chip size="small" color={data.due.length ? 'warning' : 'default'} variant={data.due.length ? 'filled' : 'outlined'} icon={<ReplayRounded />} label={`${data.due.length} reviews due`} onClick={() => setShow('due')} />
              </Stack>
            </Box>
          </Stack>
        </Card>
        <Card sx={{ p: 2, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderLeft: 4, borderColor: 'primary.main' }}>
          {data.next ? (
            <>
              <Box>
                <Typography variant="overline" color="primary">
                  {data.next.status === 'ATTEMPTED' ? 'Finish what you started' : 'Next up in your sheet'}
                </Typography>
                <Typography variant="h4" sx={{ fontWeight: 700, cursor: 'pointer' }} onClick={() => onOpen(data.next!.id)}>
                  {data.next.title}
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5, mb: 1 }} flexWrap="wrap" useFlexGap>
                  <StatusChip value={data.next.difficulty} />
                  {data.next.sheetSection && <Typography variant="body2" color="text.secondary">{data.next.sheetSection}</Typography>}
                </Stack>
                <LinkButtons p={data.next} />
              </Box>
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                <Button variant="contained" startIcon={<PlayArrowRounded />} onClick={() => void timer(data.next!)}>
                  Start timer
                </Button>
                <Button variant="outlined" color="success" onClick={() => void setDone(data.next!, true)}>
                  Mark done
                </Button>
              </Stack>
            </>
          ) : (
            <Typography variant="h4">🎉 Every question in your sheet is solved. Keep up with the reviews.</Typography>
          )}
        </Card>
      </Box>

      {/* Sheet map: one square per question */}
      <Card sx={{ p: 2, mb: 2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
          <Typography variant="subtitle2">Sheet map</Typography>
          <Stack direction="row" spacing={1.5}>
            {[
              ['Mastered', theme.palette.primary.main],
              ['Solved', theme.palette.success.main],
              ['Attempted', theme.palette.warning.main],
              ['To do', alpha(theme.palette.text.primary, 0.12)],
            ].map(([l, c]) => (
              <Stack key={l} direction="row" spacing={0.5} alignItems="center">
                <Box sx={{ width: 10, height: 10, borderRadius: 0.5, bgcolor: c }} />
                <Typography variant="caption" color="text.secondary">
                  {l}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Stack>
        <Stack direction="row" flexWrap="wrap" useFlexGap sx={{ columnGap: 1.5, rowGap: 1 }}>
          {data.groups.map((g) => (
            <Stack key={g.name} direction="row" flexWrap="wrap" sx={{ gap: '3px', maxWidth: '100%' }} aria-label={`${g.name}: ${g.solved} of ${g.list.length} solved`}>
              {g.list.map((p) => (
                <Tooltip key={p.id} title={`${g.name} · ${p.title}`} disableInteractive>
                  <Box component="button" aria-label={p.title} onClick={() => onOpen(p.id)} sx={{ width: 13, height: 13, p: 0, border: 0, borderRadius: '3px', bgcolor: color(p), cursor: 'pointer', '&:hover, &:focus-visible': { outline: 2, outlineColor: 'primary.main' } }} />
                </Tooltip>
              ))}
            </Stack>
          ))}
        </Stack>
      </Card>

      {/* Controls */}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ mb: 1.5 }} alignItems={{ md: 'center' }}>
        <TextField
          size="small"
          placeholder="Search questions or patterns…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ maxWidth: { md: 280 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search sheet' } }}
        />
        <ToggleButtonGroup size="small" exclusive value={show} onChange={(_, v) => v && setShow(v)} aria-label="Show">
          <ToggleButton value="all">All</ToggleButton>
          <ToggleButton value="todo">To do</ToggleButton>
          <ToggleButton value="done">Done</ToggleButton>
          <ToggleButton value="due">Review due</ToggleButton>
        </ToggleButtonGroup>
        <ToggleButtonGroup size="small" value={diff} onChange={(_, v) => setDiff(v)} aria-label="Difficulty">
          <ToggleButton value="EASY">Easy</ToggleButton>
          <ToggleButton value="MEDIUM">Medium</ToggleButton>
          <ToggleButton value="HARD">Hard</ToggleButton>
        </ToggleButtonGroup>
        <Box sx={{ flex: 1 }} />
        <Button size="small" onClick={() => setOpenSections(opened.size ? new Set() : new Set(data.groups.map((g) => g.name)))}>
          {opened.size ? 'Collapse all' : 'Expand all'}
        </Button>
        <Button size="small" startIcon={<TableRowsRounded />} onClick={onShowTable}>
          Table
        </Button>
        <Button size="small" variant="outlined" startIcon={<UploadFileRounded />} onClick={() => setImportOpen(true)}>
          Re-import sheet
        </Button>
      </Stack>

      {/* Sections */}
      <Stack spacing={1.25}>
        {data.groups.map((g, gi) => {
          const rows = g.list.filter(match);
          if (filtering && rows.length === 0) return null;
          const isOpen = filtering || opened.has(g.name);
          const done = g.solved === g.list.length;
          return (
            <Card key={g.name} sx={{ overflow: 'hidden' }} data-testid="sheet-section">
              <Box
                component="button"
                onClick={() => toggleSection(g.name)}
                aria-expanded={isOpen}
                sx={{ all: 'unset', boxSizing: 'border-box', width: '100%', cursor: 'pointer', px: 2, py: 1.25, display: 'flex', alignItems: 'center', gap: 1.5, '&:hover': { bgcolor: 'action.hover' }, '&:focus-visible': { outline: 2, outlineColor: 'primary.main' } }}
              >
                <Box sx={{ width: 28, height: 28, borderRadius: 1.5, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 13, bgcolor: done ? 'success.main' : alpha(theme.palette.primary.main, 0.14), color: done ? 'success.contrastText' : 'primary.main', flexShrink: 0 }}>
                  {done ? '✓' : gi + 1}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700 }} noWrap>
                    {g.name}
                  </Typography>
                  <LinearProgress variant="determinate" value={(g.solved / g.list.length) * 100} color="success" sx={{ height: 5, borderRadius: 3, mt: 0.5, maxWidth: 360 }} />
                </Box>
                <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  {g.solved}/{g.list.length}
                </Typography>
                <ExpandMoreRounded sx={{ transition: 'transform .2s', transform: isOpen ? 'rotate(180deg)' : 'none', color: 'text.secondary' }} />
              </Box>
              <Collapse in={isOpen} unmountOnExit>
                {rows.map((p) => {
                  const dueOn = p.nextRevision?.dueDate.slice(0, 10);
                  return (
                    <Stack
                      key={p.id}
                      direction="row"
                      alignItems="center"
                      spacing={1}
                      sx={{ px: { xs: 1, sm: 2 }, py: 0.5, borderTop: 1, borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' } }}
                      data-testid="sheet-row"
                    >
                      <Checkbox checked={optimistic[p.id] ?? isSolved(p)} onChange={(e) => void setDone(p, e.target.checked)} color="success" slotProps={{ input: { 'aria-label': `Done: ${p.title}` } }} />
                      <Typography variant="caption" color="text.secondary" sx={{ width: 28, textAlign: 'right', fontVariantNumeric: 'tabular-nums', display: { xs: 'none', sm: 'block' } }}>
                        {p.sheetOrder ?? ''}
                      </Typography>
                      <Box sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => onOpen(p.id)}>
                        <Typography sx={{ fontWeight: 600, textDecoration: isSolved(p) ? 'line-through' : 'none', textDecorationColor: alpha(theme.palette.text.primary, 0.35), opacity: isSolved(p) ? 0.75 : 1 }}>{p.title}</Typography>
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ display: { xs: 'flex', md: 'none' }, mt: 0.25 }}>
                          <LinkButtons p={p} />
                        </Stack>
                      </Box>
                      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
                        <LinkButtons p={p} />
                      </Box>
                      <Tooltip title={p.difficulty.toLowerCase()}>
                        <Box sx={{ width: 24, height: 24, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 800, flexShrink: 0, color: p.difficulty === 'EASY' ? 'success.main' : p.difficulty === 'MEDIUM' ? 'warning.main' : 'error.main', bgcolor: (t) => alpha(p.difficulty === 'EASY' ? t.palette.success.main : p.difficulty === 'MEDIUM' ? t.palette.warning.main : t.palette.error.main, 0.14) }}>
                          {DIFF_SHORT[p.difficulty]}
                        </Box>
                      </Tooltip>
                      <Box sx={{ width: 120, display: { xs: 'none', sm: 'block' }, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {p.status === 'MASTERED' ? (
                          <StatusChip value="MASTERED" />
                        ) : p.status === 'ATTEMPTED' ? (
                          <StatusChip value="ATTEMPTED" />
                        ) : dueOn ? (
                          <Typography variant="caption" color={dueOn <= today ? 'warning.main' : 'text.secondary'} sx={{ fontWeight: dueOn <= today ? 700 : 400 }}>
                            review {relativeDay(dueOn, today)}
                          </Typography>
                        ) : null}
                      </Box>
                      <Tooltip title="Start a focus timer">
                        <IconButton size="small" aria-label={`Timer for ${p.title}`} onClick={() => void timer(p)} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
                          <PlayArrowRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  );
                })}
              </Collapse>
            </Card>
          );
        })}
      </Stack>
      {dialog}
    </Box>
  );
}
