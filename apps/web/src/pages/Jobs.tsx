import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import {
  Box,
  Button,
  Card,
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
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AddRounded from '@mui/icons-material/AddRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import ViewKanbanRounded from '@mui/icons-material/ViewKanbanRounded';
import TableRowsRounded from '@mui/icons-material/TableRowsRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import EventRounded from '@mui/icons-material/EventRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import WorkOutlineRounded from '@mui/icons-material/WorkOutlineRounded';
import { JOB_STATUS_LABEL, JOB_STATUS_ORDER } from '@levelup/shared';
import {
  useCreateInterviewMutation,
  useDeleteInterviewMutation,
  useDeleteJobMutation,
  useJobQuery,
  useJobStatsQuery,
  useJobsQuery,
  useMoveJobMutation,
  useUpdateInterviewMutation,
  useUpdateJobMutation,
} from '../api/endpoints';
import type { Job, JobStatus } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, ErrorState, LoadingList, PageHeader, PriorityChip, QueryState, SectionCard, StatCard, StatusChip, useConfirm, useToast } from '../components/ui';
import { TaskDialog } from '../components/TaskDialog';
import { Chart } from '../components/Chart';
import { fmtDate, fmtDateTime, relativeDay, todayIso } from '../lib/format';
import { openQuickAdd, useAppDispatch } from '../store';

function StatusMenu({ job }: { job: Job }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [move] = useMoveJobMutation();
  const toast = useToast();
  return (
    <>
      <IconButton size="small" aria-label={`Change stage for ${job.company}`} onClick={(e) => (e.stopPropagation(), setAnchor(e.currentTarget))}>
        <MoreVertRounded fontSize="small" />
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} onClick={(e) => e.stopPropagation()}>
        {JOB_STATUS_ORDER.map((s) => (
          <MenuItem
            key={s}
            selected={s === job.status}
            onClick={() => {
              setAnchor(null);
              if (s !== job.status) move({ id: job.id, status: s }).unwrap().then(() => toast(`Moved to ${JOB_STATUS_LABEL[s]}`)).catch((e) => toast(errorMessage(e), 'error'));
            }}
          >
            Move to {JOB_STATUS_LABEL[s]}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function KanbanCard({ job, onOpen, today }: { job: Job; onOpen: (id: string) => void; today: string }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: job.id, data: { status: job.status } });
  const overdue = job.followUpDate && job.followUpDate <= today;
  return (
    <Card
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(job.id)}
      sx={{
        p: 1.5,
        cursor: 'grab',
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        opacity: isDragging ? 0.8 : 1,
        zIndex: isDragging ? 10 : 'auto',
        position: 'relative',
        touchAction: 'none',
      }}
      aria-label={`${job.company}, ${job.role}. Drag to change stage or use the menu.`}
    >
      <Stack direction="row" alignItems="flex-start" spacing={0.5}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }} noWrap>
            {job.company}
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {job.role}
          </Typography>
        </Box>
        <StatusMenu job={job} />
      </Stack>
      <Stack direction="row" spacing={0.5} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
        {job.priority && <PriorityChip value={job.priority} />}
        {job.followUpDate && <Chip size="small" color={overdue ? 'error' : 'default'} variant="outlined" label={`follow up ${relativeDay(job.followUpDate, today)}`} sx={{ height: 22 }} />}
        {job.interviews.filter((i) => i.outcome === 'PENDING' && i.scheduledAt).slice(0, 1).map((i) => (
          <Chip key={i.id} size="small" icon={<EventRounded />} label={fmtDateTime(i.scheduledAt)} sx={{ height: 22 }} />
        ))}
      </Stack>
    </Card>
  );
}

function KanbanColumn({ status, jobs, onOpen, today }: { status: JobStatus; jobs: Job[]; onOpen: (id: string) => void; today: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const theme = useTheme();
  return (
    <Paper ref={setNodeRef} sx={{ p: 1.25, minWidth: 260, width: 260, flexShrink: 0, bgcolor: isOver ? alpha(theme.palette.primary.main, 0.08) : 'background.paper', transition: 'background-color 120ms' }} aria-label={`${JOB_STATUS_LABEL[status]} column`}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1, px: 0.5 }}>
        <StatusChip value={status} />
        <Typography variant="caption" color="text.secondary">
          {jobs.length}
        </Typography>
      </Stack>
      <Stack spacing={1} sx={{ minHeight: 80 }}>
        {jobs.map((j) => (
          <KanbanCard key={j.id} job={j} onOpen={onOpen} today={today} />
        ))}
      </Stack>
    </Paper>
  );
}

function JobDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useJobQuery(id ?? '', { skip: !id });
  const [update, u] = useUpdateJobMutation();
  const [move] = useMoveJobMutation();
  const [remove] = useDeleteJobMutation();
  const [createIv] = useCreateInterviewMutation();
  const [updateIv] = useUpdateInterviewMutation();
  const [deleteIv] = useDeleteInterviewMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const [f, setF] = useState<Partial<Job>>({});
  const [ivOpen, setIvOpen] = useState(false);
  const [iv, setIv] = useState({ name: '', type: '', scheduledAt: '', interviewer: '' });
  const [taskOpen, setTaskOpen] = useState(false);
  const j = q.data;
  useEffect(() => {
    if (j) setF({ ...j });
  }, [j]);
  const set = (k: keyof Job) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!j) return;
    const keys = ['company', 'role', 'location', 'workMode', 'url', 'description', 'salaryText', 'appliedDate', 'followUpDate', 'resumeRef', 'source', 'recruiterName', 'recruiterEmail', 'recruiterPhone', 'rejectionReason', 'offerAmount', 'offerDeadline', 'offerDecision', 'priority', 'notes'] as const;
    const body: Record<string, unknown> = {};
    keys.forEach((k) => {
      const v = f[k];
      body[k] = v === '' ? (['company', 'role'].includes(k) ? v : k === 'url' || k === 'recruiterEmail' ? '' : null) : v;
    });
    try {
      await update({ id: j.id, ...body }).unwrap();
      toast('Application saved');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  return (
    <Drawer anchor="right" open={Boolean(id)} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: '100%', sm: 620, lg: 760 } } } }}>
      {!j ? (
        <Box sx={{ p: 3 }}>{q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <LoadingList rows={8} />}</Box>
      ) : (
        <Box sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack direction="row" alignItems="flex-start" spacing={1} sx={{ mb: 2 }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="h2">{j.company}</Typography>
              <Typography color="text.secondary">{j.role}</Typography>
              {j.url && (
                <Link href={j.url} target="_blank" rel="noopener noreferrer" sx={{ fontSize: 14 }}>
                  Job posting <OpenInNewRounded sx={{ fontSize: 13 }} />
                </Link>
              )}
            </Box>
            <IconButton aria-label="Close" onClick={onClose}>
              <CloseRounded />
            </IconButton>
          </Stack>
          <TextField select label="Stage" value={j.status} onChange={(e) => move({ id: j.id, status: e.target.value }).unwrap().then(() => toast('Stage updated'))} sx={{ mb: 2, maxWidth: 240 }}>
            {JOB_STATUS_ORDER.map((s) => (
              <MenuItem key={s} value={s}>
                {JOB_STATUS_LABEL[s]}
              </MenuItem>
            ))}
          </TextField>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Company" value={f.company ?? ''} onChange={set('company')} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Role" value={f.role ?? ''} onChange={set('role')} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Location" value={f.location ?? ''} onChange={set('location')} />
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <TextField select label="Mode" value={f.workMode ?? ''} onChange={set('workMode')}>
                <MenuItem value="">—</MenuItem>
                <MenuItem value="ONSITE">On-site</MenuItem>
                <MenuItem value="HYBRID">Hybrid</MenuItem>
                <MenuItem value="REMOTE">Remote</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <TextField select label="Priority" value={f.priority ?? ''} onChange={set('priority')}>
                <MenuItem value="">—</MenuItem>
                {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => (
                  <MenuItem key={p} value={p}>
                    {p.toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={12}>
              <TextField label="Job URL" value={f.url ?? ''} onChange={set('url')} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Salary / CTC" value={f.salaryText ?? ''} onChange={set('salaryText')} placeholder="e.g. ₹12–16 LPA" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Resume version" value={f.resumeRef ?? ''} onChange={set('resumeRef')} placeholder="e.g. resume-backend-v3.pdf" />
            </Grid>
            <Grid size={{ xs: 6 }}>
              <TextField type="date" label="Applied on" value={f.appliedDate ?? ''} onChange={set('appliedDate')} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
            <Grid size={{ xs: 6 }}>
              <TextField type="date" label="Follow up on" value={f.followUpDate ?? ''} onChange={set('followUpDate')} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Source" value={f.source ?? ''} onChange={set('source')} placeholder="LinkedIn, Naukri, referral…" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Recruiter" value={f.recruiterName ?? ''} onChange={set('recruiterName')} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Recruiter email" value={f.recruiterEmail ?? ''} onChange={set('recruiterEmail')} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Recruiter phone" value={f.recruiterPhone ?? ''} onChange={set('recruiterPhone')} />
            </Grid>
            <Grid size={12}>
              <TextField label="Job description" multiline minRows={3} maxRows={12} value={f.description ?? ''} onChange={set('description')} />
            </Grid>
            {(j.status === 'OFFER' || f.offerAmount) && (
              <>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField label="Offer amount" value={f.offerAmount ?? ''} onChange={set('offerAmount')} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <TextField type="date" label="Decision deadline" value={f.offerDeadline ?? ''} onChange={set('offerDeadline')} slotProps={{ inputLabel: { shrink: true } }} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <TextField select label="Decision" value={f.offerDecision ?? ''} onChange={set('offerDecision')}>
                    <MenuItem value="">—</MenuItem>
                    {['PENDING', 'NEGOTIATING', 'ACCEPTED', 'DECLINED'].map((x) => (
                      <MenuItem key={x} value={x}>
                        {x.toLowerCase()}
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>
              </>
            )}
            {(j.status === 'REJECTED' || f.rejectionReason) && (
              <Grid size={12}>
                <TextField label="Rejection reason / learnings" multiline minRows={2} value={f.rejectionReason ?? ''} onChange={set('rejectionReason')} />
              </Grid>
            )}
            <Grid size={12}>
              <TextField label="Notes" multiline minRows={2} value={f.notes ?? ''} onChange={set('notes')} />
            </Grid>
          </Grid>
          <Button variant="contained" sx={{ mt: 2 }} disabled={u.isLoading} onClick={() => void save()}>
            Save details
          </Button>

          <Divider sx={{ my: 3 }} />
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h4">Interview rounds</Typography>
            <Button size="small" startIcon={<AddRounded />} onClick={() => (setIv({ name: '', type: '', scheduledAt: '', interviewer: '' }), setIvOpen(true))}>
              Add round
            </Button>
          </Stack>
          {j.interviews.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No rounds yet.
            </Typography>
          ) : (
            <Stack spacing={1} sx={{ mt: 1 }}>
              {j.interviews.map((r) => (
                <Paper key={r.id} sx={{ p: 1.5 }}>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <Box sx={{ flex: 1 }}>
                      <Typography sx={{ fontWeight: 600 }}>{r.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {[r.type, r.scheduledAt && fmtDateTime(r.scheduledAt), r.interviewer].filter(Boolean).join(' · ')}
                      </Typography>
                    </Box>
                    <TextField select size="small" value={r.outcome} onChange={(e) => updateIv({ id: r.id, outcome: e.target.value })} sx={{ width: 130 }} slotProps={{ htmlInput: { 'aria-label': 'Outcome' } }}>
                      {['PENDING', 'PASSED', 'FAILED', 'CANCELLED'].map((o) => (
                        <MenuItem key={o} value={o}>
                          {o.toLowerCase()}
                        </MenuItem>
                      ))}
                    </TextField>
                    <IconButton size="small" aria-label="Delete round" onClick={async () => (await confirm({ title: 'Delete this round?', danger: true, confirmLabel: 'Delete' })) && deleteIv({ id: r.id })}>
                      <DeleteOutlineRounded fontSize="small" />
                    </IconButton>
                  </Stack>
                  <TextField sx={{ mt: 1 }} label="Feedback & learnings" multiline minRows={1} defaultValue={r.feedback ?? ''} onBlur={(e) => e.target.value !== (r.feedback ?? '') && updateIv({ id: r.id, feedback: e.target.value })} />
                </Paper>
              ))}
            </Stack>
          )}

          <Divider sx={{ my: 3 }} />
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h4">Follow-up tasks</Typography>
            <Button size="small" startIcon={<AddRounded />} onClick={() => setTaskOpen(true)}>
              Add task
            </Button>
          </Stack>
          <List dense disablePadding>
            {(j.tasks ?? []).map((t) => (
              <ListItem key={t.id} disableGutters>
                <ListItemText primary={t.title} secondary={t.dueDate ? `due ${fmtDate(t.dueDate)}` : undefined} />
                <StatusChip value={t.status} />
              </ListItem>
            ))}
          </List>

          <Divider sx={{ my: 3 }} />
          <Typography variant="h4" sx={{ mb: 1 }}>
            Timeline
          </Typography>
          <Stack spacing={1}>
            {(j.events ?? []).map((e) => (
              <Stack key={e.id} direction="row" spacing={1.5} alignItems="center">
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main' }} />
                <Typography variant="body2" sx={{ flex: 1 }}>
                  {e.fromStatus ? `${JOB_STATUS_LABEL[e.fromStatus]} → ` : ''}
                  <strong>{JOB_STATUS_LABEL[e.toStatus]}</strong>
                  {e.note ? ` · ${e.note}` : ''}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {fmtDateTime(e.changedAt)}
                </Typography>
              </Stack>
            ))}
          </Stack>

          <Divider sx={{ my: 3 }} />
          <Stack direction="row" spacing={1}>
            <Button onClick={() => remove({ id: j.id }).then(() => (toast(j.archivedAt ? 'Restored' : 'Archived'), onClose()))}>{j.archivedAt ? 'Restore' : 'Archive'}</Button>
            <Button
              color="error"
              onClick={async () => {
                if (await confirm({ title: `Delete ${j.company} application?`, description: 'History and interview notes will be removed permanently.', danger: true, confirmLabel: 'Delete' })) {
                  await remove({ id: j.id, hard: true });
                  onClose();
                }
              }}
            >
              Delete
            </Button>
          </Stack>
          <Dialog open={ivOpen} onClose={() => setIvOpen(false)} fullWidth maxWidth="xs">
            <DialogTitle>Add interview round</DialogTitle>
            <DialogContent>
              <Stack spacing={2} sx={{ pt: 1 }}>
                <TextField autoFocus label="Round name" value={iv.name} onChange={(e) => setIv({ ...iv, name: e.target.value })} placeholder="Technical round 1" />
                <TextField label="Type" value={iv.type} onChange={(e) => setIv({ ...iv, type: e.target.value })} placeholder="DSA, system design, HR…" />
                <TextField type="datetime-local" label="When" value={iv.scheduledAt} onChange={(e) => setIv({ ...iv, scheduledAt: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
                <TextField label="Interviewer" value={iv.interviewer} onChange={(e) => setIv({ ...iv, interviewer: e.target.value })} />
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setIvOpen(false)}>Cancel</Button>
              <Button
                variant="contained"
                disabled={!iv.name.trim()}
                onClick={() =>
                  createIv({ jobId: j.id, name: iv.name, type: iv.type || null, interviewer: iv.interviewer || null, scheduledAt: iv.scheduledAt ? new Date(iv.scheduledAt).toISOString() : null })
                    .unwrap()
                    .then(() => setIvOpen(false))
                    .catch((e) => toast(errorMessage(e), 'error'))
                }
              >
                Add
              </Button>
            </DialogActions>
          </Dialog>
          <TaskDialog open={taskOpen} onClose={() => setTaskOpen(false)} defaults={{ jobId: j.id, category: 'CAREER', dueDate: j.followUpDate ?? todayIso() }} />
        </Box>
      )}
    </Drawer>
  );
}

type SortKey = 'updatedAt' | 'appliedDate' | 'company' | 'followUpDate';

export default function JobsPage() {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'kanban' | 'table'>(() => (localStorage.getItem('lu.jobsView') as 'kanban' | 'table') ?? 'kanban');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'updatedAt', dir: 'desc' });
  const q = useJobsQuery({ q: search || undefined, status: status || undefined, sort: sort.key, dir: sort.dir, includeArchived: archived || undefined });
  const stats = useJobStatsQuery();
  const [move] = useMoveJobMutation();
  const dispatch = useAppDispatch();
  const toast = useToast();
  const today = todayIso();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }), useSensor(KeyboardSensor));
  const open = (id: string) => setParams({ open: id });
  useEffect(() => localStorage.setItem('lu.jobsView', view), [view]);

  const onDragEnd = (e: DragEndEvent) => {
    const to = e.over?.id as JobStatus | undefined;
    const from = e.active.data.current?.status as JobStatus | undefined;
    if (to && from && to !== from) move({ id: String(e.active.id), status: to }).unwrap().then(() => toast(`Moved to ${JOB_STATUS_LABEL[to]}`)).catch((err) => toast(errorMessage(err), 'error'));
  };

  const s = stats.data as { total: number; funnel: { stage: string; count: number }[]; conversion: { responseRate: number; interviewRate: number; offerRate: number } } | undefined;
  const funnelOption = useMemo(
    () =>
      s && {
        tooltip: { trigger: 'item' },
        series: [{ type: 'funnel', left: 10, right: 10, top: 8, bottom: 8, minSize: '20%', label: { formatter: '{b}: {c}' }, data: s.funnel.map((f) => ({ name: JOB_STATUS_LABEL[f.stage], value: f.count })) }],
      },
    [s],
  );
  const sortBy = (key: SortKey) => setSort((x) => ({ key, dir: x.key === key && x.dir === 'desc' ? 'asc' : 'desc' }));

  return (
    <Box>
      <PageHeader
        eyebrow="Career"
        title="Job applications"
        subtitle="Track every application from saved to offer. LevelUp never applies on your behalf — you stay in control."
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => dispatch(openQuickAdd('job'))}>
            Add application
          </Button>
        }
      />
      {s && s.total > 0 && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid size={{ xs: 12, md: 7 }}>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <StatCard label="Applications" value={s.funnel[0].count} hint={`${s.total} tracked in total`} />
              <StatCard label="Response rate" value={`${s.conversion.responseRate}%`} hint="reached screening or later" color="info" />
              <StatCard label="Interview rate" value={`${s.conversion.interviewRate}%`} color="warning" />
              <StatCard label="Offer rate" value={`${s.conversion.offerRate}%`} color="success" />
            </Box>
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <SectionCard title="Conversion funnel">{funnelOption && <Chart option={funnelOption} height={180} summary={`Funnel: ${s.funnel.map((f) => `${f.stage} ${f.count}`).join(', ')}`} />}</SectionCard>
          </Grid>
        </Grid>
      )}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ mb: 2 }} alignItems={{ md: 'center' }}>
        <TextField
          placeholder="Search company, role, location…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ maxWidth: { md: 320 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search applications' } }}
        />
        {view === 'table' && (
          <TextField select label="Stage" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ maxWidth: { md: 180 } }}>
            <MenuItem value="">All</MenuItem>
            {JOB_STATUS_ORDER.map((x) => (
              <MenuItem key={x} value={x}>
                {JOB_STATUS_LABEL[x]}
              </MenuItem>
            ))}
          </TextField>
        )}
        <FormControlLabel control={<Switch size="small" checked={archived} onChange={(e) => setArchived(e.target.checked)} />} label="Archived" />
        <Box sx={{ flex: 1 }} />
        <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, v) => v && setView(v)} aria-label="View">
          <ToggleButton value="kanban" aria-label="Kanban view">
            <ViewKanbanRounded fontSize="small" sx={{ mr: 0.5 }} /> Board
          </ToggleButton>
          <ToggleButton value="table" aria-label="Table view">
            <TableRowsRounded fontSize="small" sx={{ mr: 0.5 }} /> Table
          </ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      <QueryState q={q} empty={<EmptyState icon={<WorkOutlineRounded />} title="No applications" description="Save interesting roles first, then move them through the pipeline as you apply." action={<Button variant="contained" onClick={() => dispatch(openQuickAdd('job'))}>Add application</Button>} />}>
        {(jobs) =>
          view === 'kanban' ? (
            <DndContext sensors={sensors} onDragEnd={onDragEnd}>
              <Stack direction="row" spacing={1.5} sx={{ overflowX: 'auto', pb: 2 }}>
                {JOB_STATUS_ORDER.map((st) => (
                  <KanbanColumn key={st} status={st} jobs={jobs.filter((j) => j.status === st)} onOpen={open} today={today} />
                ))}
              </Stack>
            </DndContext>
          ) : (
            <Paper sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <TableSortLabel active={sort.key === 'company'} direction={sort.dir} onClick={() => sortBy('company')}>
                        Company / role
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>Stage</TableCell>
                    <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>Salary</TableCell>
                    <TableCell>
                      <TableSortLabel active={sort.key === 'appliedDate'} direction={sort.dir} onClick={() => sortBy('appliedDate')}>
                        Applied
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel active={sort.key === 'followUpDate'} direction={sort.dir} onClick={() => sortBy('followUpDate')}>
                        Follow-up
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' } }}>Resume</TableCell>
                    <TableCell />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {jobs.map((j) => (
                    <TableRow key={j.id} hover sx={{ cursor: 'pointer' }} onClick={() => open(j.id)}>
                      <TableCell>
                        <Typography sx={{ fontWeight: 600 }}>{j.company}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {j.role}
                          {j.location ? ` · ${j.location}` : ''}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <StatusChip value={j.status} />
                      </TableCell>
                      <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>{j.salaryText ?? '—'}</TableCell>
                      <TableCell>{fmtDate(j.appliedDate, true)}</TableCell>
                      <TableCell sx={{ color: j.followUpDate && j.followUpDate <= today ? 'error.main' : undefined }}>{j.followUpDate ? relativeDay(j.followUpDate, today) : '—'}</TableCell>
                      <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' } }}>{j.resumeRef ?? '—'}</TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <StatusMenu job={j} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Paper>
          )
        }
      </QueryState>
      <JobDrawer id={params.get('open')} onClose={() => setParams({})} />
    </Box>
  );
}
