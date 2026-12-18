import { useState } from 'react';
import { Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, IconButton, LinearProgress, List, ListItem, ListItemText, Menu, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import FlagRounded from '@mui/icons-material/FlagRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import AddTaskRounded from '@mui/icons-material/AddTaskRounded';
import { useCreateGoalMutation, useDeleteGoalMutation, useGoalsQuery, useRoadmapsQuery, useUpdateGoalMutation } from '../api/endpoints';
import type { Goal } from '../api/types';
import { errorMessage } from '../api/base';
import { EmptyState, LoadingCards, PageHeader, QueryState, StatusChip, useConfirm, useToast } from '../components/ui';
import { TaskDialog } from '../components/TaskDialog';
import { fmtDate, relativeDay, todayIso } from '../lib/format';

const HORIZONS = ['WEEK', 'MONTH', 'QUARTER', 'YEAR', 'LIFE'];

function GoalDialog({ open, onClose, goal }: { open: boolean; onClose: () => void; goal: Goal | null }) {
  const roadmaps = useRoadmapsQuery(undefined, { skip: !open });
  const [create] = useCreateGoalMutation();
  const [update] = useUpdateGoalMutation();
  const toast = useToast();
  const init = () => ({
    title: goal?.title ?? '',
    description: goal?.description ?? '',
    targetDate: goal?.targetDate ?? '',
    horizon: goal?.horizon ?? 'QUARTER',
    metricLabel: goal?.metricLabel ?? '',
    targetValue: goal?.targetValue?.toString() ?? '',
    currentValue: goal?.currentValue?.toString() ?? '',
    roadmapId: goal?.roadmapId ?? '',
  });
  const [f, setF] = useState(init);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" slotProps={{ transition: { onEnter: () => setF(init()) } }}>
      <DialogTitle>{goal ? 'Edit goal' : 'New goal'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField autoFocus label="Goal" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Score 85+ in CSPDCL Programmer CBT" />
          <TextField label="Why / definition of done" multiline minRows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <Grid container spacing={2}>
            <Grid size={6}>
              <TextField select label="Horizon" value={f.horizon} onChange={(e) => setF({ ...f, horizon: e.target.value })}>
                {HORIZONS.map((h) => (
                  <MenuItem key={h} value={h}>
                    {h.toLowerCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={6}>
              <TextField type="date" label="Target date" value={f.targetDate} onChange={(e) => setF({ ...f, targetDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
          </Grid>
          <Typography variant="caption" color="text.secondary">
            Progress comes from (in order): a linked roadmap, a numeric metric, or linked tasks.
          </Typography>
          <TextField select label="Linked roadmap (optional)" value={f.roadmapId} onChange={(e) => setF({ ...f, roadmapId: e.target.value })}>
            <MenuItem value="">—</MenuItem>
            {(roadmaps.data ?? []).map((r) => (
              <MenuItem key={r.id} value={r.id}>
                {r.title}
              </MenuItem>
            ))}
          </TextField>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField label="Metric" value={f.metricLabel} onChange={(e) => setF({ ...f, metricLabel: e.target.value })} placeholder="problems solved" />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField type="number" label="Current" value={f.currentValue} onChange={(e) => setF({ ...f, currentValue: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField type="number" label="Target" value={f.targetValue} onChange={(e) => setF({ ...f, targetValue: e.target.value })} />
            </Grid>
          </Grid>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!f.title.trim()}
          onClick={async () => {
            const body = {
              title: f.title,
              description: f.description || null,
              targetDate: f.targetDate || null,
              horizon: f.horizon,
              metricLabel: f.metricLabel || null,
              targetValue: f.targetValue ? Number(f.targetValue) : null,
              currentValue: f.currentValue ? Number(f.currentValue) : null,
              roadmapId: f.roadmapId || null,
            };
            try {
              if (goal) await update({ id: goal.id, ...body }).unwrap();
              else await create(body).unwrap();
              toast(goal ? 'Goal updated' : 'Goal created');
              onClose();
            } catch (e) {
              toast(errorMessage(e), 'error');
            }
          }}
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function GoalCard({ g, onEdit, today }: { g: Goal; onEdit: () => void; today: string }) {
  const [update] = useUpdateGoalMutation();
  const [remove] = useDeleteGoalMutation();
  const confirm = useConfirm();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [taskOpen, setTaskOpen] = useState(false);
  return (
    <Card sx={{ p: 2.25, height: '100%' }}>
      <Stack direction="row" spacing={1} alignItems="flex-start">
        <Box sx={{ flex: 1 }}>
          <Stack direction="row" spacing={1} sx={{ mb: 0.5 }}>
            <StatusChip value={g.status} />
            <Chip size="small" variant="outlined" label={g.horizon.toLowerCase()} />
          </Stack>
          <Typography variant="h4">{g.title}</Typography>
          {g.description && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {g.description}
            </Typography>
          )}
        </Box>
        <IconButton size="small" aria-label="Goal options" onClick={(e) => setMenu(e.currentTarget)}>
          <MoreVertRounded fontSize="small" />
        </IconButton>
        <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
          <MenuItem onClick={() => (setMenu(null), onEdit())}>Edit</MenuItem>
          {['ACTIVE', 'PAUSED', 'COMPLETED', 'ABANDONED']
            .filter((s) => s !== g.status)
            .map((s) => (
              <MenuItem key={s} onClick={() => (setMenu(null), void update({ id: g.id, status: s }))}>
                Mark {s.toLowerCase()}
              </MenuItem>
            ))}
          <MenuItem sx={{ color: 'error.main' }} onClick={async () => (setMenu(null), (await confirm({ title: 'Delete goal?', danger: true, confirmLabel: 'Delete' })) && remove({ id: g.id }))}>
            Delete
          </MenuItem>
        </Menu>
      </Stack>
      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: 2 }}>
        <LinearProgress variant="determinate" value={g.progress} sx={{ flex: 1 }} color={g.status === 'COMPLETED' ? 'success' : 'primary'} aria-label={`${g.title} progress`} />
        <Typography sx={{ fontWeight: 700 }}>{Math.round(g.progress)}%</Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        {g.roadmap ? `Tracks roadmap: ${g.roadmap.title}` : g.targetValue ? `${g.currentValue ?? 0} / ${g.targetValue} ${g.metricLabel ?? ''}` : `${g.tasks.filter((t) => t.status === 'DONE').length}/${g.tasks.length} linked tasks done`}
        {g.targetDate ? ` · ${fmtDate(g.targetDate)} (${relativeDay(g.targetDate, today)})` : ''}
      </Typography>
      {g.targetValue && !g.roadmap && g.status === 'ACTIVE' && (
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <Button size="small" variant="outlined" onClick={() => update({ id: g.id, currentValue: (g.currentValue ?? 0) + 1 })}>
            +1
          </Button>
          <TextField size="small" type="number" label="Set current" sx={{ width: 140 }} onBlur={(e) => e.target.value && update({ id: g.id, currentValue: Number(e.target.value) })} />
        </Stack>
      )}
      {g.tasks.length > 0 && (
        <List dense disablePadding sx={{ mt: 1 }}>
          {g.tasks.slice(0, 4).map((t) => (
            <ListItem key={t.id} disableGutters>
              <ListItemText primary={t.title} slotProps={{ primary: { variant: 'body2', sx: { textDecoration: t.status === 'DONE' ? 'line-through' : 'none' } } }} />
            </ListItem>
          ))}
        </List>
      )}
      <Button size="small" startIcon={<AddTaskRounded />} sx={{ mt: 1 }} onClick={() => setTaskOpen(true)}>
        Add task toward this
      </Button>
      <TaskDialog open={taskOpen} onClose={() => setTaskOpen(false)} defaults={{ goalId: g.id }} />
    </Card>
  );
}

export default function GoalsPage() {
  const q = useGoalsQuery();
  const today = todayIso();
  const [dialog, setDialog] = useState<{ open: boolean; goal: Goal | null }>({ open: false, goal: null });
  return (
    <Box>
      <PageHeader
        eyebrow="Direction"
        title="Goals"
        subtitle="Connect long-term goals to roadmaps, metrics and daily tasks. Paused goals are fine — sustainable beats intense."
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setDialog({ open: true, goal: null })}>
            New goal
          </Button>
        }
      />
      <QueryState q={q} loading={<LoadingCards count={3} height={180} />} empty={<EmptyState icon={<FlagRounded />} title="No goals yet" description='Example: "Clear CSPDCL Programmer with 85+", "Solve 300 DSA problems", "Land a backend role".' action={<Button variant="contained" onClick={() => setDialog({ open: true, goal: null })}>Create goal</Button>} />}>
        {(list) => (
          <Grid container spacing={2}>
            {list.map((g) => (
              <Grid key={g.id} size={{ xs: 12, md: 6, xl: 4 }}>
                <GoalCard g={g} today={today} onEdit={() => setDialog({ open: true, goal: g })} />
              </Grid>
            ))}
          </Grid>
        )}
      </QueryState>
      <GoalDialog open={dialog.open} goal={dialog.goal} onClose={() => setDialog({ open: false, goal: null })} />
    </Box>
  );
}
