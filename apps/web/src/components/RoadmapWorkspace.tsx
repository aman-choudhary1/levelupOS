import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  InputAdornment,
  LinearProgress,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import RadioButtonUncheckedRounded from '@mui/icons-material/RadioButtonUncheckedRounded';
import TimelapseRounded from '@mui/icons-material/TimelapseRounded';
import StarRounded from '@mui/icons-material/StarRounded';
import SubdirectoryArrowRightRounded from '@mui/icons-material/SubdirectoryArrowRightRounded';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import LockClockRounded from '@mui/icons-material/LockClockRounded';
import {
  useCreateSubjectMutation,
  useCreateTopicMutation,
  useDeleteSubjectMutation,
  useReorderSubjectsMutation,
  useReorderTopicsMutation,
  useRoadmapQuery,
  useUpdateSubjectMutation,
  useUpdateTopicMutation,
} from '../api/endpoints';
import type { Subject, Topic, TopicStatus } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, ErrorState, LoadingList, useConfirm, useToast } from './ui';
import { TopicDrawer, provenanceLabel } from './TopicDrawer';
import { MasteryChip, SourceChip } from './exam/Mastery';
import { fmtDate, minutesLabel } from '../lib/format';

const NEXT: Record<TopicStatus, TopicStatus> = { NOT_STARTED: 'LEARNING', LEARNING: 'COMPLETED', COMPLETED: 'MASTERED', MASTERED: 'NOT_STARTED' };
const STATUS_ICON: Record<TopicStatus, React.ReactElement> = {
  NOT_STARTED: <RadioButtonUncheckedRounded color="disabled" />,
  LEARNING: <TimelapseRounded color="info" />,
  COMPLETED: <CheckCircleRounded color="success" />,
  MASTERED: <StarRounded color="primary" />,
};

function TopicRow({ t, onOpen, depth = 0, isFirst, isLast, onMove, prereqsUnmet }: { t: Topic; onOpen: (id: string) => void; depth?: number; isFirst: boolean; isLast: boolean; onMove: (dir: -1 | 1) => void; prereqsUnmet: boolean }) {
  const [update] = useUpdateTopicMutation();
  const toast = useToast();
  const prov = provenanceLabel(t.provenance);
  return (
    <ListItem
      disablePadding
      sx={{ pl: depth * 3 }}
      secondaryAction={
        <Stack direction="row" spacing={0} sx={{ display: { xs: 'none', sm: 'flex' } }}>
          <IconButton size="small" aria-label="Move up" disabled={isFirst} onClick={() => onMove(-1)}>
            <ArrowUpwardRounded fontSize="inherit" />
          </IconButton>
          <IconButton size="small" aria-label="Move down" disabled={isLast} onClick={() => onMove(1)}>
            <ArrowDownwardRounded fontSize="inherit" />
          </IconButton>
        </Stack>
      }
    >
      <Tooltip title={`Status: ${t.status.replace('_', ' ').toLowerCase()} — click to advance`}>
        <IconButton
          aria-label={`Advance status of ${t.title}`}
          onClick={() =>
            update({ id: t.id, status: NEXT[t.status] })
              .unwrap()
              .then(() => NEXT[t.status] === 'COMPLETED' && toast('Completed — review scheduled for tomorrow'))
              .catch((e) => toast(errorMessage(e), 'error'))
          }
        >
          {STATUS_ICON[t.status]}
        </IconButton>
      </Tooltip>
      <ListItemButton onClick={() => onOpen(t.id)} sx={{ py: 0.75, pr: { sm: 10 } }}>
        <ListItemText
          primary={
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              {depth > 0 && <SubdirectoryArrowRightRounded sx={{ fontSize: 16, color: 'text.secondary' }} />}
              <span style={{ fontWeight: 600, opacity: t.archivedAt ? 0.5 : 1 }}>{t.title}</span>
              {prereqsUnmet && <LockClockRounded sx={{ fontSize: 16, color: 'warning.main' }} titleAccess="Prerequisites pending" />}
              {prov && prov.label !== 'Custom' && <Chip size="small" variant="outlined" color={prov.color} label={prov.label} sx={{ height: 20, fontSize: 11 }} />}
              {t.mastery && t.mastery !== 'NOT_STARTED' && <MasteryChip state={t.mastery} accuracy={t.masteryAccuracy} answered={t.masteryAnswered} />}
              {t.officiallyVerified && <SourceChip provenance={t.provenance} verified />}
              {t.archivedAt && <Chip size="small" label="archived" sx={{ height: 20 }} />}
            </Stack>
          }
          secondary={[t.details && t.details.slice(0, 140), t.nextRevision && `review ${fmtDate(t.nextRevision, true)}`, t.studyMinutes ? minutesLabel(t.studyMinutes) : null, t.confidence ? `understanding ${t.confidence}/5` : null]
            .filter(Boolean)
            .join(' · ')}
          slotProps={{ primary: { component: 'div' }, secondary: { noWrap: false } }}
        />
      </ListItemButton>
    </ListItem>
  );
}

function SubjectBlock({ s, onOpen, filter, allTopics, defaultExpanded, isFirst, isLast, onMoveSubject }: { s: Subject; onOpen: (id: string) => void; filter: (t: Topic) => boolean; allTopics: Topic[]; defaultExpanded: boolean; isFirst: boolean; isLast: boolean; onMoveSubject: (dir: -1 | 1) => void }) {
  const [createTopic, ct] = useCreateTopicMutation();
  const [reorder] = useReorderTopicsMutation();
  const [updateSubject] = useUpdateSubjectMutation();
  const [deleteSubject] = useDeleteSubjectMutation();
  const confirm = useConfirm();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [rename, setRename] = useState(false);
  const [name, setName] = useState(s.title);
  const roots = s.topics.filter((t) => !t.parentId);
  const visible = roots.filter((t) => filter(t) || s.topics.some((c) => c.parentId === t.id && filter(c)));
  const doneMap = new Map(allTopics.map((t) => [t.id, t.status === 'COMPLETED' || t.status === 'MASTERED']));
  const move = (list: Topic[], id: string, dir: -1 | 1) => {
    const ids = list.map((t) => t.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void reorder({ subjectId: s.id, ids: [...ids, ...s.topics.filter((t) => !list.includes(t)).map((t) => t.id)] });
  };
  if (!visible.length && s.topics.length) return null;
  return (
    <Accordion defaultExpanded={defaultExpanded} disableGutters sx={{ mb: 1, '&:before': { display: 'none' }, borderRadius: '12px !important', opacity: s.archivedAt ? 0.6 : 1 }}>
      <AccordionSummary expandIcon={<ExpandMoreRounded />} sx={{ '& .MuiAccordionSummary-content': { alignItems: 'center', gap: 2, minWidth: 0 } }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography sx={{ fontWeight: 700 }}>{s.title}</Typography>
            {s.section && <Chip size="small" label={s.section.toLowerCase()} sx={{ height: 20 }} />}
            {s.priority && <Chip size="small" variant="outlined" label={`${s.priority.toLowerCase()} priority`} sx={{ height: 20 }} title="Provisional study priority, not official weightage" />}
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 0.75, maxWidth: 420 }}>
            <LinearProgress variant="determinate" value={s.progress.percent} sx={{ flex: 1, height: 6 }} aria-label={`${s.title} progress`} />
            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
              {s.progress.completed}/{s.progress.total}
            </Typography>
          </Stack>
        </Box>
        <IconButton
          component="span"
          size="small"
          aria-label={`${s.title} options`}
          onClick={(e) => {
            e.stopPropagation();
            setMenu(e.currentTarget);
          }}
        >
          <MoreVertRounded />
        </IconButton>
      </AccordionSummary>
      <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => (setMenu(null), setRename(true))}>Rename / edit</MenuItem>
        <MenuItem disabled={isFirst} onClick={() => (setMenu(null), onMoveSubject(-1))}>
          Move up
        </MenuItem>
        <MenuItem disabled={isLast} onClick={() => (setMenu(null), onMoveSubject(1))}>
          Move down
        </MenuItem>
        {s.archivedAt ? (
          <MenuItem onClick={() => (setMenu(null), void updateSubject({ id: s.id, archived: false }))}>Restore</MenuItem>
        ) : (
          <MenuItem onClick={() => (setMenu(null), void deleteSubject({ id: s.id }).then(() => toast('Subject archived')))}>Archive</MenuItem>
        )}
        <MenuItem
          sx={{ color: 'error.main' }}
          onClick={async () => {
            setMenu(null);
            if (await confirm({ title: `Delete "${s.title}"?`, description: 'All topics, notes and revisions inside will be permanently removed.', danger: true, confirmLabel: 'Delete forever', typeToConfirm: 'DELETE' })) {
              await deleteSubject({ id: s.id, hard: true });
              toast('Subject deleted');
            }
          }}
        >
          Delete permanently
        </MenuItem>
      </Menu>
      <AccordionDetails sx={{ pt: 0 }}>
        {s.description && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {s.description}
          </Typography>
        )}
        <List dense disablePadding>
          {visible.map((t, i) => {
            const children = s.topics.filter((c) => c.parentId === t.id);
            return (
              <Box key={t.id}>
                <TopicRow t={t} onOpen={onOpen} isFirst={i === 0} isLast={i === visible.length - 1} onMove={(d) => move(visible, t.id, d)} prereqsUnmet={(t.prerequisiteIds ?? []).some((p) => !doneMap.get(p))} />
                {children.filter(filter).map((c, j, arr) => (
                  <TopicRow key={c.id} t={c} depth={1} onOpen={onOpen} isFirst={j === 0} isLast={j === arr.length - 1} onMove={(d) => move(children, c.id, d)} prereqsUnmet={(c.prerequisiteIds ?? []).some((p) => !doneMap.get(p))} />
                ))}
              </Box>
            );
          })}
        </List>
        <Stack direction="row" spacing={1} sx={{ mt: 1 }} component="form" onSubmit={(e) => e.preventDefault()}>
          <TextField placeholder="Add a topic…" value={title} onChange={(e) => setTitle(e.target.value)} slotProps={{ htmlInput: { 'aria-label': `Add topic to ${s.title}` } }} />
          <Button
            type="submit"
            variant="outlined"
            disabled={!title.trim() || ct.isLoading}
            onClick={() =>
              createTopic({ subjectId: s.id, title })
                .unwrap()
                .then(() => setTitle(''))
                .catch((e) => toast(errorMessage(e), 'error'))
            }
          >
            Add
          </Button>
        </Stack>
      </AccordionDetails>
      <Dialog open={rename} onClose={() => setRename(false)} fullWidth maxWidth="xs">
        <DialogTitle>Edit subject</DialogTitle>
        <DialogContent>
          <TextField sx={{ mt: 1 }} autoFocus label="Title" value={name} onChange={(e) => setName(e.target.value)} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRename(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => void updateSubject({ id: s.id, title: name }).then(() => setRename(false))}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Accordion>
  );
}

/** Full editable roadmap: subjects → topics → subtopics with progress, filters and a topic drawer. */
export function RoadmapWorkspace({ roadmapId, sectionFilter, showProvenanceNote }: { roadmapId: string; sectionFilter?: 'TECHNICAL' | 'GENERAL'; showProvenanceNote?: boolean }) {
  const [params, setParams] = useSearchParams();
  const [includeArchived, setIncludeArchived] = useState(false);
  const q = useRoadmapQuery({ id: roadmapId, includeArchived });
  const [createSubject, cs] = useCreateSubjectMutation();
  const [reorderSubjects] = useReorderSubjectsMutation();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'ALL' | TopicStatus | 'DUE'>('ALL');
  const [newSubject, setNewSubject] = useState('');
  const openId = params.get('topic');
  const setOpen = (id: string | null) => {
    const p = new URLSearchParams(params);
    if (id) p.set('topic', id);
    else p.delete('topic');
    setParams(p, { replace: true });
  };
  useEffect(() => setSearch(''), [roadmapId]);
  const allTopics = useMemo(() => q.data?.subjects.flatMap((s) => s.topics) ?? [], [q.data]);

  if (q.isLoading) return <LoadingList rows={8} />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const rm = q.data;
  const subjects = rm.subjects.filter((s) => !sectionFilter || s.section === sectionFilter);
  const needle = search.toLowerCase();
  const filter = (t: Topic) =>
    (!needle || t.title.toLowerCase().includes(needle) || (t.details ?? '').toLowerCase().includes(needle)) &&
    (status === 'ALL' || (status === 'DUE' ? Boolean(t.nextRevision) : t.status === status));
  const moveSubject = (id: string, dir: -1 | 1) => {
    const ids = rm.subjects.map((s) => s.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void reorderSubjects({ roadmapId, ids });
  };

  return (
    <Box>
      {showProvenanceNote && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Topic list combines your <strong>user-prepared syllabus</strong> with clearly labelled <strong>recommended additions</strong>. It is <strong>not</strong> a verified official syllabus — check cspc.co.in. Priorities are provisional study priorities, not official weightage.
        </Alert>
      )}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }} alignItems={{ md: 'center' }}>
        <TextField
          placeholder="Filter topics…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ maxWidth: { md: 320 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded fontSize="small" />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Filter topics' },
          }}
        />
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          {(['ALL', 'NOT_STARTED', 'LEARNING', 'COMPLETED', 'MASTERED', 'DUE'] as const).map((s) => (
            <Chip key={s} label={s === 'DUE' ? 'Review scheduled' : s.replace('_', ' ').toLowerCase()} color={status === s ? 'primary' : 'default'} variant={status === s ? 'filled' : 'outlined'} onClick={() => setStatus(s)} />
          ))}
        </Stack>
        <Box sx={{ flex: 1 }} />
        <FormControlLabel control={<Switch size="small" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />} label="Show archived" />
      </Stack>
      {subjects.length === 0 ? (
        <EmptyState title="No subjects yet" description="Add your first subject (or module) below, then add topics and subtopics to it." />
      ) : (
        subjects.map((s, i) => (
          <SubjectBlock
            key={s.id}
            s={s}
            onOpen={setOpen}
            filter={filter}
            allTopics={allTopics}
            defaultExpanded={subjects.length <= 3 || Boolean(needle) || status !== 'ALL' || s.topics.some((t) => t.id === openId)}
            isFirst={i === 0}
            isLast={i === subjects.length - 1}
            onMoveSubject={(d) => moveSubject(s.id, d)}
          />
        ))
      )}
      <Stack direction="row" spacing={1} sx={{ mt: 2, maxWidth: 520 }} component="form" onSubmit={(e) => e.preventDefault()}>
        <TextField label="New subject / module" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} />
        <Button
          type="submit"
          variant="contained"
          startIcon={<AddRounded />}
          disabled={!newSubject.trim() || cs.isLoading}
          onClick={() =>
            createSubject({ roadmapId, title: newSubject, section: sectionFilter ?? null })
              .unwrap()
              .then(() => setNewSubject(''))
              .catch((e) => toast(errorMessage(e), 'error'))
          }
        >
          Add
        </Button>
      </Stack>
      <TopicDrawer topicId={openId} onClose={() => setOpen(null)} allTopics={allTopics} />
    </Box>
  );
}
