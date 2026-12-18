import { lazy, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  Grid,
  IconButton,
  InputAdornment,
  Link,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import PushPinRounded from '@mui/icons-material/PushPinRounded';
import PushPinOutlined from '@mui/icons-material/PushPinOutlined';
import EditRounded from '@mui/icons-material/EditRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import AutoStoriesRounded from '@mui/icons-material/AutoStoriesRounded';
import { useCreateNoteMutation, useDeleteNoteMutation, useLazyResolveNoteQuery, useNoteQuery, useNotesQuery, useNoteTagsQuery, useProjectsQuery, useUpdateNoteMutation } from '../api/endpoints';
import type { Note } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, ErrorState, LoadingList, PageHeader, useConfirm, useToast } from '../components/ui';
import { Markdown, MarkdownEditor } from '../components/Markdown';
import { TopicPicker } from '../components/TopicPicker';
import { CODE_LANGUAGES } from '../components/CodeBlock';
import { fmtDate } from '../lib/format';

const CodeBlock = lazy(() => import('../components/CodeBlock'));

function NoteEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useNoteQuery(id);
  const tags = useNoteTagsQuery();
  const projects = useProjectsQuery();
  const [update, u] = useUpdateNoteMutation();
  const [remove] = useDeleteNoteMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState<Partial<Note>>({});
  const [, setParams] = useSearchParams();
  const n = q.data;
  useEffect(() => {
    if (n) {
      setF({ ...n });
      setEditing(!n.markdown && n.kind !== 'BOOKMARK');
    }
  }, [n?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isLoading) return <LoadingList rows={8} />;
  if (q.isError || !n) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const save = async () => {
    try {
      await update({ id: n.id, title: f.title, markdown: f.markdown ?? '', kind: f.kind, language: f.language ?? null, url: f.url ?? '', category: f.category || null, tags: f.tags ?? [], topicId: f.topicId ?? null, projectId: f.projectId ?? null, pinned: f.pinned }).unwrap();
      toast('Saved');
      setEditing(false);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  return (
    <Paper sx={{ p: { xs: 2, md: 3 }, minHeight: 480 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <IconButton aria-label="Back to list" onClick={onClose} sx={{ display: { md: 'none' } }}>
          <ArrowBackRounded />
        </IconButton>
        {editing ? (
          <TextField variant="standard" value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} slotProps={{ input: { sx: { fontSize: 22, fontWeight: 700 } }, htmlInput: { 'aria-label': 'Title' } }} />
        ) : (
          <Typography variant="h2" sx={{ flex: 1 }}>
            {n.title}
          </Typography>
        )}
        <Box sx={{ flex: editing ? 0 : 1 }} />
        <Tooltip title={n.pinned ? 'Unpin' : 'Pin'}>
          <IconButton aria-label="Pin note" onClick={() => update({ id: n.id, pinned: !n.pinned })}>
            {n.pinned ? <PushPinRounded color="primary" /> : <PushPinOutlined />}
          </IconButton>
        </Tooltip>
        {!editing && (
          <Button startIcon={<EditRounded />} onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
        <Tooltip title="Delete">
          <IconButton
            aria-label="Delete note"
            onClick={async () => {
              if (await confirm({ title: `Delete "${n.title}"?`, danger: true, confirmLabel: 'Delete' })) {
                await remove({ id: n.id });
                onClose();
              }
            }}
          >
            <DeleteOutlineRounded />
          </IconButton>
        </Tooltip>
      </Stack>
      {editing ? (
        <Stack spacing={2}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 3 }}>
              <TextField select label="Type" value={f.kind ?? 'NOTE'} onChange={(e) => setF({ ...f, kind: e.target.value as Note['kind'] })}>
                <MenuItem value="NOTE">Note</MenuItem>
                <MenuItem value="SNIPPET">Code snippet</MenuItem>
                <MenuItem value="BOOKMARK">Bookmark</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 3 }}>
              <Autocomplete freeSolo options={(tags.data?.categories ?? []).map((c) => c.name)} value={f.category ?? ''} onInputChange={(_, v) => setF({ ...f, category: v })} renderInput={(p) => <TextField {...p} label="Category" />} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Autocomplete multiple freeSolo options={(tags.data?.tags ?? []).map((t) => t.name)} value={f.tags ?? []} onChange={(_, v) => setF({ ...f, tags: v as string[] })} renderInput={(p) => <TextField {...p} label="Tags" placeholder="Enter to add" />} />
            </Grid>
            {f.kind === 'BOOKMARK' && (
              <Grid size={12}>
                <TextField label="URL" value={f.url ?? ''} onChange={(e) => setF({ ...f, url: e.target.value })} />
              </Grid>
            )}
            {f.kind === 'SNIPPET' && (
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField select label="Language" value={f.language ?? 'python'} onChange={(e) => setF({ ...f, language: e.target.value })}>
                  {CODE_LANGUAGES.map((l) => (
                    <MenuItem key={l} value={l}>
                      {l}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            )}
            <Grid size={{ xs: 12, sm: f.kind === 'SNIPPET' ? 4 : 6 }}>
              <TopicPicker value={f.topicId ?? null} onChange={(t) => setF({ ...f, topicId: t })} label="Linked topic" />
            </Grid>
            <Grid size={{ xs: 12, sm: f.kind === 'SNIPPET' ? 4 : 6 }}>
              <TextField select label="Linked project" value={f.projectId ?? ''} onChange={(e) => setF({ ...f, projectId: e.target.value || null })}>
                <MenuItem value="">—</MenuItem>
                {(projects.data ?? []).map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.title}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
          </Grid>
          {f.kind === 'SNIPPET' ? (
            <TextField
              label="Code"
              multiline
              minRows={12}
              value={f.markdown ?? ''}
              onChange={(e) => setF({ ...f, markdown: e.target.value })}
              slotProps={{ input: { sx: { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 13 } }, htmlInput: { spellCheck: false } }}
            />
          ) : (
            <MarkdownEditor value={f.markdown ?? ''} onChange={(v) => setF({ ...f, markdown: v })} minRows={14} />
          )}
          <Stack direction="row" spacing={1}>
            <Button variant="contained" disabled={u.isLoading || !f.title?.trim()} onClick={() => void save()}>
              Save
            </Button>
            <Button onClick={() => (setF({ ...n }), setEditing(false))}>Cancel</Button>
          </Stack>
        </Stack>
      ) : (
        <Box>
          <Stack direction="row" spacing={0.75} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
            <Chip size="small" label={n.kind.toLowerCase()} />
            {n.category && <Chip size="small" variant="outlined" label={n.category} />}
            {n.tags.map((t) => (
              <Chip key={t} size="small" variant="outlined" label={`#${t}`} onClick={() => setParams({ tag: t })} />
            ))}
            {n.topic && <Chip size="small" color="primary" variant="outlined" label={`Topic: ${n.topic.title}`} />}
            {n.project && <Chip size="small" color="secondary" variant="outlined" label={`Project: ${n.project.title}`} />}
            <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>
              Updated {fmtDate(n.updatedAt)}
            </Typography>
          </Stack>
          {n.url && (
            <Link href={n.url} target="_blank" rel="noopener noreferrer" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mb: 2 }}>
              {n.url} <OpenInNewRounded sx={{ fontSize: 14 }} />
            </Link>
          )}
          {n.kind === 'SNIPPET' ? (
            <Suspense fallback={<Skeleton variant="rounded" height={200} />}>
              <CodeBlock code={n.markdown} language={n.language ?? 'text'} />
            </Suspense>
          ) : n.markdown ? (
            <Markdown>{n.markdown}</Markdown>
          ) : (
            <Typography color="text.secondary">Empty note.</Typography>
          )}
          {(n.backlinks ?? []).length > 0 && (
            <Box sx={{ mt: 3, pt: 2, borderTop: 1, borderColor: 'divider' }}>
              <Typography variant="overline" color="text.secondary">
                Linked from
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {n.backlinks!.map((b) => (
                  <Chip key={b.id} label={b.title} onClick={() => setParams({ open: b.id })} />
                ))}
              </Stack>
            </Box>
          )}
        </Box>
      )}
    </Paper>
  );
}

export default function NotesPage() {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const tag = params.get('tag') ?? undefined;
  const openId = params.get('open');
  const titleParam = params.get('title');
  const q = useNotesQuery({ q: search || undefined, kind: kind || undefined, tag });
  const tags = useNoteTagsQuery();
  const [create] = useCreateNoteMutation();
  const [resolve] = useLazyResolveNoteQuery();
  const toast = useToast();

  // [[Wiki link]] navigation: open the note by title, or offer to create it.
  useEffect(() => {
    if (!titleParam) return;
    void resolve(titleParam)
      .unwrap()
      .then((r) => {
        if (r) setParams({ open: r.id }, { replace: true });
        else
          void create({ title: titleParam, markdown: '' })
            .unwrap()
            .then((n) => {
              toast(`Created note "${titleParam}"`);
              setParams({ open: n.id }, { replace: true });
            });
      });
  }, [titleParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const newNote = (k: 'NOTE' | 'SNIPPET' | 'BOOKMARK') =>
    create({ title: k === 'SNIPPET' ? 'New snippet' : k === 'BOOKMARK' ? 'New bookmark' : 'Untitled note', kind: k, markdown: '', language: k === 'SNIPPET' ? 'python' : null })
      .unwrap()
      .then((n) => setParams({ open: n.id }))
      .catch((e) => toast(errorMessage(e), 'error'));

  const list = (
    <Paper sx={{ p: 1.5 }}>
      <TextField
        placeholder="Search notes…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search notes' } }}
      />
      <ToggleButtonGroup exclusive size="small" value={kind} onChange={(_, v) => setKind(v ?? '')} sx={{ mt: 1, display: 'flex' }}>
        <ToggleButton value="" sx={{ flex: 1 }}>
          All
        </ToggleButton>
        <ToggleButton value="NOTE" sx={{ flex: 1 }}>
          Notes
        </ToggleButton>
        <ToggleButton value="SNIPPET" sx={{ flex: 1 }}>
          Code
        </ToggleButton>
        <ToggleButton value="BOOKMARK" sx={{ flex: 1 }}>
          Links
        </ToggleButton>
      </ToggleButtonGroup>
      {(tags.data?.tags.length ?? 0) > 0 && (
        <Stack direction="row" spacing={0.5} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
          {tag && <Chip size="small" label={`#${tag} ×`} color="primary" onClick={() => setParams({})} />}
          {tags.data!.tags
            .filter((t) => t.name !== tag)
            .slice(0, 14)
            .map((t) => (
              <Chip key={t.name} size="small" variant="outlined" label={`#${t.name} ${t.count}`} onClick={() => setParams({ tag: t.name })} />
            ))}
        </Stack>
      )}
      {q.isLoading ? (
        <LoadingList rows={6} />
      ) : (q.data ?? []).length === 0 ? (
        <EmptyState compact icon={<AutoStoriesRounded />} title="No notes" description="Capture concepts, snippets and bookmarks. Link notes with [[Title]]." />
      ) : (
        <List dense sx={{ mt: 1, maxHeight: { md: 'calc(100dvh - 330px)' }, overflow: 'auto' }}>
          {(q.data ?? []).map((n) => (
            <ListItemButton key={n.id} selected={n.id === openId} onClick={() => setParams({ open: n.id })} sx={{ alignItems: 'flex-start' }}>
              <ListItemText
                primary={
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    {n.pinned && <PushPinRounded sx={{ fontSize: 14 }} color="primary" />}
                    <span style={{ fontWeight: 600 }}>{n.title}</span>
                  </Stack>
                }
                secondary={`${n.kind === 'NOTE' ? '' : n.kind.toLowerCase() + ' · '}${fmtDate(n.updatedAt)}${n.excerpt ? ` · ${n.excerpt.replace(/[#*`>\-[\]]/g, '').slice(0, 80)}` : ''}`}
                slotProps={{ primary: { component: 'div' } }}
              />
            </ListItemButton>
          ))}
        </List>
      )}
    </Paper>
  );

  return (
    <Box>
      <PageHeader
        eyebrow="Second brain"
        title="Knowledge base"
        subtitle="Markdown notes, code snippets and bookmarks with tags, categories, topic/project links, [[wiki links]] and backlinks."
        actions={
          <>
            <Button variant="outlined" onClick={() => newNote('SNIPPET')}>
              Snippet
            </Button>
            <Button variant="outlined" onClick={() => newNote('BOOKMARK')}>
              Bookmark
            </Button>
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => newNote('NOTE')}>
              Note
            </Button>
          </>
        }
      />
      <Grid container spacing={2}>
        {(desktop || !openId) && <Grid size={{ xs: 12, md: 4, lg: 3.5 }}>{list}</Grid>}
        {(desktop || openId) && (
          <Grid size={{ xs: 12, md: 8, lg: 8.5 }}>
            {openId ? <NoteEditor key={openId} id={openId} onClose={() => setParams({})} /> : <Paper sx={{ p: 4 }}><EmptyState icon={<AutoStoriesRounded />} title="Select or create a note" description="Tip: type [[Another note]] in Markdown to link notes together." /></Paper>}
          </Grid>
        )}
      </Grid>
    </Box>
  );
}
