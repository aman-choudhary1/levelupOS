import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Chip, Dialog, InputAdornment, List, ListItemButton, ListItemIcon, ListItemText, ListSubheader, TextField, Typography } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import AddTaskRounded from '@mui/icons-material/AddTaskRounded';
import NoteAddRounded from '@mui/icons-material/NoteAddRounded';
import WorkOutlineRounded from '@mui/icons-material/WorkOutlineRounded';
import PlayCircleRounded from '@mui/icons-material/PlayCircleRounded';
import ContrastRounded from '@mui/icons-material/ContrastRounded';
import QuizRounded from '@mui/icons-material/QuizRounded';
import ArticleRounded from '@mui/icons-material/ArticleRounded';
import { ALL_NAV } from './nav';
import { useSearchQuery } from '../api/endpoints';
import { openQuickAdd, setPalette, setThemePref, useAppDispatch, useAppSelector } from '../store';

interface Cmd {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  run: () => void;
}

function useDebounced<T>(v: T, ms = 220) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

export function CommandPalette() {
  const open = useAppSelector((s) => s.ui.paletteOpen);
  const theme = useAppSelector((s) => s.ui.themePref);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const debounced = useDebounced(q.trim());
  const search = useSearchQuery(debounced, { skip: !open || debounced.length < 2 });
  const listRef = useRef<HTMLUListElement>(null);

  const close = () => {
    dispatch(setPalette(false));
    setQ('');
    setActive(0);
  };

  const commands = useMemo<Cmd[]>(() => {
    const base: Cmd[] = [
      { id: 'a-task', group: 'Actions', label: 'New task', hint: 'n', icon: <AddTaskRounded />, run: () => dispatch(openQuickAdd('task')) },
      { id: 'a-note', group: 'Actions', label: 'New note', icon: <NoteAddRounded />, run: () => dispatch(openQuickAdd('note')) },
      { id: 'a-job', group: 'Actions', label: 'Add job application', icon: <WorkOutlineRounded />, run: () => dispatch(openQuickAdd('job')) },
      { id: 'a-focus', group: 'Actions', label: 'Start focus session', icon: <PlayCircleRounded />, run: () => navigate('/focus?start=1') },
      { id: 'a-mock', group: 'Actions', label: 'Take a mock test', icon: <QuizRounded />, run: () => navigate('/exam?tab=mocks') },
      { id: 'a-theme', group: 'Actions', label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`, icon: <ContrastRounded />, run: () => dispatch(setThemePref(theme === 'dark' ? 'light' : 'dark')) },
      ...ALL_NAV.map((n) => ({ id: `n-${n.to}`, group: 'Go to', label: n.label, hint: n.shortcut, icon: n.icon, run: () => navigate(n.to), keywords: n.keywords })),
    ];
    const needle = q.toLowerCase().trim();
    const filtered = needle ? base.filter((c) => `${c.label} ${(c as { keywords?: string }).keywords ?? ''}`.toLowerCase().includes(needle)) : base;
    const r = search.data;
    const results: Cmd[] = [];
    if (r && needle.length >= 2) {
      const icon = <ArticleRounded />;
      (r.topics ?? []).forEach((t) => {
        const tt = t as { id: string; title: string; subject: { title: string; roadmap: { id: string; title: string } } };
        results.push({ id: `t-${tt.id}`, group: 'Topics', label: tt.title, hint: tt.subject.roadmap.title, icon, run: () => navigate(`/learn/${tt.subject.roadmap.id}?topic=${tt.id}`) });
      });
      (r.notes ?? []).forEach((n) => results.push({ id: `no-${n.id}`, group: 'Notes', label: String(n.title), icon, run: () => navigate(`/notes?open=${n.id}`) }));
      (r.problems ?? []).forEach((p) => results.push({ id: `p-${p.id}`, group: 'DSA', label: String(p.title), hint: String(p.difficulty), icon, run: () => navigate(`/dsa?open=${p.id}`) }));
      (r.jobs ?? []).forEach((j) => results.push({ id: `j-${j.id}`, group: 'Jobs', label: `${j.company} — ${j.role}`, hint: String(j.status), icon, run: () => navigate(`/jobs?open=${j.id}`) }));
      (r.tasks ?? []).forEach((t) => results.push({ id: `k-${t.id}`, group: 'Tasks', label: String(t.title), hint: String(t.status), icon, run: () => navigate('/planner') }));
      (r.projects ?? []).forEach((p) => results.push({ id: `pr-${p.id}`, group: 'Projects', label: String(p.title), icon, run: () => navigate(`/projects/${p.id}`) }));
      (r.roadmaps ?? []).forEach((p) => results.push({ id: `rm-${p.id}`, group: 'Roadmaps', label: String(p.title), icon, run: () => navigate(`/learn/${p.id}`) }));
      (r.questions ?? []).forEach((p) => results.push({ id: `q-${p.id}`, group: 'Questions', label: String(p.stem).slice(0, 90), icon, run: () => navigate('/exam?tab=bank') }));
      (r.resources ?? []).forEach((p) => results.push({ id: `res-${p.id}`, group: 'Resources', label: String(p.title), icon, run: () => p.url && window.open(String(p.url), '_blank', 'noopener') }));
    }
    return [...filtered, ...results];
  }, [q, search.data, theme, dispatch, navigate]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  let lastGroup = '';
  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { position: 'fixed', top: { xs: 16, sm: '12vh' }, m: 1 } } }} aria-label="Command palette">
      <Box sx={{ p: 1.5, borderBottom: 1, borderColor: 'divider' }}>
        <TextField
          autoFocus
          placeholder="Search everything or type a command…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(commands.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter' && commands[active]) {
              e.preventDefault();
              commands[active].run();
              close();
            }
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded />
                </InputAdornment>
              ),
              endAdornment: <Chip size="small" label="Esc" variant="outlined" />,
            },
            htmlInput: { 'aria-label': 'Search commands', role: 'combobox', 'aria-expanded': true, 'aria-controls': 'palette-list' },
          }}
        />
      </Box>
      <List id="palette-list" ref={listRef} role="listbox" dense sx={{ maxHeight: '55vh', overflow: 'auto', py: 0.5 }}>
        {commands.length === 0 && (
          <Typography sx={{ p: 3, textAlign: 'center' }} color="text.secondary">
            {search.isFetching ? 'Searching…' : 'No matches'}
          </Typography>
        )}
        {commands.map((c, i) => {
          const header = c.group !== lastGroup ? c.group : null;
          lastGroup = c.group;
          return (
            <Box key={c.id}>
              {header && <ListSubheader sx={{ bgcolor: 'background.paper', lineHeight: '32px' }}>{header}</ListSubheader>}
              <ListItemButton
                role="option"
                aria-selected={i === active}
                data-active={i === active}
                selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => {
                  c.run();
                  close();
                }}
                sx={{ mx: 1 }}
              >
                {c.icon && <ListItemIcon sx={{ minWidth: 36 }}>{c.icon}</ListItemIcon>}
                <ListItemText primary={c.label} slotProps={{ primary: { noWrap: true } }} />
                {c.hint && <Chip size="small" label={c.hint} variant="outlined" sx={{ ml: 1, fontSize: 11 }} />}
              </ListItemButton>
            </Box>
          );
        })}
      </List>
    </Dialog>
  );
}
