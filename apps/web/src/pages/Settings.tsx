import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Slider,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import DownloadRounded from '@mui/icons-material/DownloadRounded';
import UploadFileRounded from '@mui/icons-material/UploadFileRounded';
import { dashboardWidgetIds, isValidTimeZone } from '@levelup/shared';
import { useAutoBackupQuery, useRunAutoBackupMutation, useChangePasswordMutation, useImportBackupMutation, useLogoutAllMutation, useReseedMutation, useSessionsQuery, useSettingsQuery, useUpdateSettingsMutation } from '../api/endpoints';
import { errorMessage, apiError } from '../api/base';
import { ErrorState, LoadingList, PageHeader, SectionCard, useConfirm, useToast } from '../components/ui';
import { setThemePref, useAppDispatch, useAppSelector, type ThemePref } from '../store';
import { fmtDateTime } from '../lib/format';

const WIDGET_LABEL: Record<string, string> = {
  nextActions: 'Next best moves',
  kpis: 'Key stats',
  examCountdown: 'Exam countdown & today’s plan',
  priorities: 'Today’s priorities',
  revisions: 'Due revisions',
  learning: 'Learning progress',
  weekly: 'Weekly chart',
  heatmap: 'Activity heatmap',
  deadlines: 'Upcoming deadlines',
  jobs: 'Job pipeline',
  habits: 'Habits today',
  playlists: 'YouTube playlists',
  level: 'Level & XP',
};
const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'UTC'];

function Profile() {
  const q = useSettingsQuery();
  const [update, u] = useUpdateSettingsMutation();
  const themePref = useAppSelector((s) => s.ui.themePref);
  const dispatch = useAppDispatch();
  const toast = useToast();
  const [f, setF] = useState({ name: '', timezone: 'Asia/Kolkata', examDate: '' });
  useEffect(() => {
    if (q.data) setF({ name: q.data.user.name, timezone: q.data.user.timezone, examDate: q.data.preferences.examDate ?? '' });
  }, [q.data]);
  if (!q.data) return <LoadingList />;
  return (
    <SectionCard title="Profile & preferences">
      <Stack spacing={2} sx={{ maxWidth: 520 }}>
        <TextField label="Display name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <TextField label="Email (sign-in)" value={q.data.user.email} disabled helperText="Change via npm run owner:create -- --reset-password on the server." />
        <TextField select label="Timezone" value={TIMEZONES.includes(f.timezone) ? f.timezone : 'custom'} onChange={(e) => e.target.value !== 'custom' && setF({ ...f, timezone: e.target.value })} helperText="All local dates, streaks and daily stats use this timezone.">
          {TIMEZONES.map((t) => (
            <MenuItem key={t} value={t}>
              {t}
            </MenuItem>
          ))}
          {!TIMEZONES.includes(f.timezone) && <MenuItem value="custom">{f.timezone}</MenuItem>}
        </TextField>
        <TextField type="date" label="CSPDCL exam date (when announced)" value={f.examDate} onChange={(e) => setF({ ...f, examDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} helperText="Powers the exam countdown. Leave empty until the official date is published." />
        <TextField
          select
          label="Theme"
          value={themePref}
          onChange={(e) => {
            dispatch(setThemePref(e.target.value as ThemePref));
            void update({ theme: e.target.value });
          }}
        >
          <MenuItem value="dark">Dark</MenuItem>
          <MenuItem value="light">Light</MenuItem>
          <MenuItem value="system">Follow system</MenuItem>
        </TextField>
        <Button
          variant="contained"
          sx={{ alignSelf: 'flex-start' }}
          disabled={u.isLoading || !f.name.trim() || !isValidTimeZone(f.timezone)}
          onClick={() =>
            update({ name: f.name, timezone: f.timezone, preferences: { examDate: f.examDate || null } })
              .unwrap()
              .then(() => toast('Profile saved'))
              .catch((e) => toast(errorMessage(e), 'error'))
          }
        >
          Save
        </Button>
      </Stack>
    </SectionCard>
  );
}

function Targets() {
  const q = useSettingsQuery();
  const [update, u] = useUpdateSettingsMutation();
  const toast = useToast();
  const [dailyMinutes, setDailyMinutes] = useState(210);
  const [prefs, setPrefs] = useState({ dailyPracticeTarget: 40, careerDailyTarget: 1, weeklyStudyHoursTarget: 24, pomodoroFocusMinutes: 25, pomodoroBreakMinutes: 5, pomodoroLongBreakMinutes: 15, showProductivityScore: true });
  const [w, setW] = useState({ task: 30, learning: 25, practice: 20, habits: 15, career: 10 });
  useEffect(() => {
    if (!q.data) return;
    setDailyMinutes(q.data.user.dailyMinutes);
    setPrefs({ ...q.data.preferences });
    setW({ ...q.data.scoreWeights });
  }, [q.data]);
  if (!q.data) return <LoadingList />;
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  const num = (k: keyof typeof prefs) => (e: React.ChangeEvent<HTMLInputElement>) => setPrefs({ ...prefs, [k]: Number(e.target.value) });
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Study targets">
          <Stack spacing={2}>
            <TextField type="number" label="Daily study budget (minutes)" value={dailyMinutes} onChange={(e) => setDailyMinutes(Number(e.target.value))} helperText="Exam plan suggests 210 min/day. Set what is sustainable." slotProps={{ htmlInput: { min: 0, max: 1440 } }} />
            <TextField type="number" label="Weekly study hours target" value={prefs.weeklyStudyHoursTarget} onChange={num('weeklyStudyHoursTarget')} />
            <TextField type="number" label="Daily practice target (MCQs + DSA attempts)" value={prefs.dailyPracticeTarget} onChange={num('dailyPracticeTarget')} />
            <TextField type="number" label="Daily career actions target (0 = exclude from score)" value={prefs.careerDailyTarget} onChange={num('careerDailyTarget')} />
            <Grid container spacing={2}>
              <Grid size={4}>
                <TextField type="number" label="Pomodoro" value={prefs.pomodoroFocusMinutes} onChange={num('pomodoroFocusMinutes')} />
              </Grid>
              <Grid size={4}>
                <TextField type="number" label="Break" value={prefs.pomodoroBreakMinutes} onChange={num('pomodoroBreakMinutes')} />
              </Grid>
              <Grid size={4}>
                <TextField type="number" label="Long break" value={prefs.pomodoroLongBreakMinutes} onChange={num('pomodoroLongBreakMinutes')} />
              </Grid>
            </Grid>
          </Stack>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Productivity score weights" subtitle="Components with no target for a day are excluded and the rest renormalised.">
          <FormControlLabel control={<Switch checked={prefs.showProductivityScore} onChange={(e) => setPrefs({ ...prefs, showProductivityScore: e.target.checked })} />} label="Show productivity score on dashboard" />
          {(Object.keys(w) as (keyof typeof w)[]).map((k) => (
            <Box key={k} sx={{ mt: 1 }}>
              <Typography variant="body2">
                {k} — {w[k]}
                {total ? ` (${Math.round((w[k] / total) * 100)}% effective)` : ''}
              </Typography>
              <Slider value={w[k]} min={0} max={100} step={5} onChange={(_, v) => setW({ ...w, [k]: v as number })} aria-label={`${k} weight`} />
            </Box>
          ))}
          {total === 0 && <Alert severity="warning">All weights are zero — the score will be hidden.</Alert>}
        </SectionCard>
      </Grid>
      <Grid size={12}>
        <Button
          variant="contained"
          disabled={u.isLoading}
          onClick={() =>
            update({ dailyMinutes, preferences: prefs, scoreWeights: w })
              .unwrap()
              .then(() => toast('Targets saved'))
              .catch((e) => toast(errorMessage(e), 'error'))
          }
        >
          Save targets
        </Button>
      </Grid>
    </Grid>
  );
}

function PlannerPrefs() {
  const q = useSettingsQuery();
  const [update, u] = useUpdateSettingsMutation();
  const toast = useToast();
  const [f, setF] = useState({ dayStartTime: '07:00', dayEndTime: '22:30', planBreakMinutes: 10, maxFocusBlockMinutes: 90, playlistMinutesPerDay: 60, shutdownTime: '21:30' });
  useEffect(() => {
    if (!q.data) return;
    const p = q.data.preferences;
    setF({ dayStartTime: p.dayStartTime, dayEndTime: p.dayEndTime, planBreakMinutes: p.planBreakMinutes, maxFocusBlockMinutes: p.maxFocusBlockMinutes, playlistMinutesPerDay: p.playlistMinutesPerDay, shutdownTime: p.shutdownTime });
  }, [q.data]);
  if (!q.data) return <LoadingList />;
  const num = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) });
  const txt = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <SectionCard title="Daily planner" subtitle="Used by “Plan my day” on the Today page">
      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 4 }}>
          <TextField type="time" label="Day starts" value={f.dayStartTime} onChange={txt('dayStartTime')} slotProps={{ inputLabel: { shrink: true } }} />
        </Grid>
        <Grid size={{ xs: 6, md: 4 }}>
          <TextField type="time" label="Day ends" value={f.dayEndTime} onChange={txt('dayEndTime')} slotProps={{ inputLabel: { shrink: true } }} />
        </Grid>
        <Grid size={{ xs: 6, md: 4 }}>
          <TextField type="time" label="Shutdown reminder" value={f.shutdownTime} onChange={txt('shutdownTime')} slotProps={{ inputLabel: { shrink: true } }} helperText="Evening review shows up an hour before" />
        </Grid>
        <Grid size={{ xs: 6, md: 4 }}>
          <TextField type="number" label="Break between blocks (min)" value={f.planBreakMinutes} onChange={num('planBreakMinutes')} slotProps={{ htmlInput: { min: 0, max: 60 } }} />
        </Grid>
        <Grid size={{ xs: 6, md: 4 }}>
          <TextField type="number" label="Longest focus block (min)" value={f.maxFocusBlockMinutes} onChange={num('maxFocusBlockMinutes')} slotProps={{ htmlInput: { min: 25, max: 180 } }} />
        </Grid>
        <Grid size={{ xs: 6, md: 4 }}>
          <TextField type="number" label="YouTube playlist time / day (min)" value={f.playlistMinutesPerDay} onChange={num('playlistMinutesPerDay')} slotProps={{ htmlInput: { min: 0, max: 600 } }} helperText="0 = don’t plan videos" />
        </Grid>
        <Grid size={12}>
          <Button
            variant="contained"
            disabled={u.isLoading || f.dayStartTime >= f.dayEndTime}
            onClick={() =>
              update({ preferences: f })
                .unwrap()
                .then(() => toast('Planner settings saved'))
                .catch((e) => toast(errorMessage(e), 'error'))
            }
          >
            Save planner settings
          </Button>
          {f.dayStartTime >= f.dayEndTime && (
            <Typography variant="caption" color="error" sx={{ ml: 2 }}>
              Day must end after it starts.
            </Typography>
          )}
        </Grid>
      </Grid>
    </SectionCard>
  );
}

function Widgets() {
  const q = useSettingsQuery();
  const [update] = useUpdateSettingsMutation();
  const toast = useToast();
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    if (q.data) setOrder(q.data.preferences.dashboardWidgets);
  }, [q.data]);
  const hidden = dashboardWidgetIds.filter((w) => !order.includes(w));
  const save = (next: string[]) => {
    setOrder(next);
    void update({ preferences: { dashboardWidgets: next } }).unwrap().then(() => toast('Dashboard updated'));
  };
  const move = (i: number, d: -1 | 1) => {
    const next = [...order];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save(next);
  };
  return (
    <SectionCard title="Dashboard widgets" subtitle="Choose what appears and in which order">
      <List dense sx={{ maxWidth: 520 }}>
        {order.map((w, i) => (
          <ListItem
            key={w}
            secondaryAction={
              <>
                <IconButton size="small" disabled={i === 0} aria-label="Move up" onClick={() => move(i, -1)}>
                  <ArrowUpwardRounded fontSize="small" />
                </IconButton>
                <IconButton size="small" disabled={i === order.length - 1} aria-label="Move down" onClick={() => move(i, 1)}>
                  <ArrowDownwardRounded fontSize="small" />
                </IconButton>
              </>
            }
          >
            <Checkbox checked onChange={() => save(order.filter((x) => x !== w))} inputProps={{ 'aria-label': `Hide ${WIDGET_LABEL[w]}` }} />
            <ListItemText primary={WIDGET_LABEL[w]} />
          </ListItem>
        ))}
        {hidden.map((w) => (
          <ListItem key={w}>
            <Checkbox checked={false} onChange={() => save([...order, w])} inputProps={{ 'aria-label': `Show ${WIDGET_LABEL[w]}` }} />
            <ListItemText primary={WIDGET_LABEL[w]} secondary="hidden" />
          </ListItem>
        ))}
      </List>
    </SectionCard>
  );
}

function Notifications() {
  const q = useSettingsQuery();
  const [update] = useUpdateSettingsMutation();
  const toast = useToast();
  if (!q.data) return <LoadingList />;
  const p = q.data.preferences;
  const toggle = (k: 'notifyRevisions' | 'notifyFollowUps' | 'notifyTasks' | 'browserNotifications') => async (_: unknown, v: boolean) => {
    if (k === 'browserNotifications' && v && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return toast('Browser notifications were blocked', 'warning');
    }
    await update({ preferences: { [k]: v } });
  };
  return (
    <SectionCard title="Reminders & notifications" subtitle="Reminders are computed from your data each time you open the app.">
      <Stack>
        <FormControlLabel control={<Switch checked={p.notifyRevisions} onChange={toggle('notifyRevisions')} />} label="Revision reminders" />
        <FormControlLabel control={<Switch checked={p.notifyTasks} onChange={toggle('notifyTasks')} />} label="Due and overdue tasks" />
        <FormControlLabel control={<Switch checked={p.notifyFollowUps} onChange={toggle('notifyFollowUps')} />} label="Job follow-ups, interviews and offer deadlines" />
        <FormControlLabel control={<Switch checked={p.browserNotifications} onChange={toggle('browserNotifications')} />} label="Also show browser notifications while LevelUp is open" />
        <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
          When a block of today's plan starts you get an in-app reminder; with browser notifications on, a desktop notification too.
        </Typography>
      </Stack>
    </SectionCard>
  );
}

function Data() {
  const [importBackup, ib] = useImportBackupMutation();
  const [reseed, rs] = useReseedMutation();
  const confirm = useConfirm();
  const toast = useToast();
  const [file, setFile] = useState<unknown>(null);
  const [preview, setPreview] = useState<{ tables: { name: string; rows: number }[]; totalRows: number; exportedAt: string } | null>(null);
  const csv = ['tasks', 'jobs', 'dsa', 'sessions', 'habits', 'topics', 'notes', 'attempts'];
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Export">
          <Stack spacing={1.5}>
            <Button variant="contained" startIcon={<DownloadRounded />} href="/api/v1/backup/export" sx={{ alignSelf: 'flex-start' }}>
              Download full backup (JSON)
            </Button>
            <Typography variant="caption" color="text.secondary">
              Versioned export of all your data. Never contains your password hash, sessions or API keys. Store it privately.
            </Typography>
            <Divider />
            <Typography variant="subtitle2">CSV exports</Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {csv.map((c) => (
                <Button key={c} size="small" variant="outlined" href={`/api/v1/backup/export.csv?entity=${c}`}>
                  {c}
                </Button>
              ))}
            </Stack>
          </Stack>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Restore from backup">
          <Stack spacing={1.5}>
            <Alert severity="warning">Restoring replaces ALL current data with the backup in one transaction. If anything fails, nothing changes.</Alert>
            <Button component="label" variant="outlined" startIcon={<UploadFileRounded />} sx={{ alignSelf: 'flex-start' }}>
              Choose backup file
              <input
                hidden
                type="file"
                accept="application/json,.json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const json = JSON.parse(await f.text());
                    setFile(json);
                    const r = await importBackup({ preview: true, backup: json }).unwrap();
                    setPreview(r as typeof preview);
                  } catch (err) {
                    setFile(null);
                    setPreview(null);
                    toast(err instanceof SyntaxError ? 'Not a valid JSON file' : errorMessage(err), 'error');
                  }
                }}
              />
            </Button>
            {ib.error && <Alert severity="error">{errorMessage(ib.error)} {apiError(ib.error)?.fieldErrors && JSON.stringify(apiError(ib.error)!.fieldErrors).slice(0, 200)}</Alert>}
            {preview && (
              <>
                <Typography variant="body2">
                  Backup from {fmtDateTime(preview.exportedAt)} · {preview.totalRows.toLocaleString()} rows
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {preview.tables.filter((t) => t.rows).map((t) => `${t.name}: ${t.rows}`).join(' · ')}
                </Typography>
                <Button
                  color="error"
                  variant="contained"
                  sx={{ alignSelf: 'flex-start' }}
                  disabled={ib.isLoading}
                  onClick={async () => {
                    if (await confirm({ title: 'Replace all data with this backup?', description: 'Download a fresh backup first if you might need current data.', danger: true, confirmLabel: 'Restore', typeToConfirm: 'REPLACE' })) {
                      try {
                        await importBackup({ preview: false, confirm: 'REPLACE', backup: file }).unwrap();
                        toast('Backup restored');
                        setPreview(null);
                        setFile(null);
                      } catch (err) {
                        toast(errorMessage(err), 'error');
                      }
                    }
                  }}
                >
                  Restore
                </Button>
              </>
            )}
          </Stack>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Starter content">
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Re-import the provided roadmaps, 60-day plan, DSA problems, checklists and starter question bank. Only missing items are added; your progress, dates and edits are never overwritten.
          </Typography>
          <Button variant="outlined" disabled={rs.isLoading} onClick={() => reseed().unwrap().then((r) => toast(`Added: ${Object.entries(r).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ') || 'nothing new'}`))}>
            Re-import starter content
          </Button>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <AutoBackupCard />
        <SectionCard title="Database backups" sx={{ mt: 2 }}>
          <Typography variant="body2" color="text.secondary">
            For full database snapshots run <code>npm run backup</code> on the server (pg_dump, saved to <code>backups/</code>), and <code>npm run restore -- backups/&lt;file&gt;</code> to restore. See docs/DEPLOYMENT.md.
          </Typography>
        </SectionCard>
      </Grid>
    </Grid>
  );
}

function AutoBackupCard() {
  const q = useAutoBackupQuery();
  const [run, r] = useRunAutoBackupMutation();
  const toast = useToast();
  const d = q.data;
  return (
    <SectionCard title="Automatic daily backup" subtitle="The server saves a compressed copy of all your data once a day while it is running.">
      {!d ? (
        <Typography variant="body2" color="text.secondary">Loading…</Typography>
      ) : (
        <Stack spacing={1.25}>
          <Typography variant="body2">
            {d.enabled ? '✅ On' : '⏸ Off (set AUTO_BACKUP=true in .env)'} · keeps the newest {d.keep} · folder <code>{d.dir}</code>
          </Typography>
          {d.lastError && <Alert severity="error">Last backup failed: {d.lastError}</Alert>}
          <Typography variant="caption" color="text.secondary" data-testid="auto-backup-latest">
            {d.files.length ? `Latest: ${d.files[0]!.date} · ${d.files.length} file(s) on disk` : 'No automatic backup yet.'}
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button size="small" variant="outlined" disabled={r.isLoading} onClick={() => run().unwrap().then(() => toast('Backup saved')).catch((e) => toast(errorMessage(e), 'error'))}>
              {r.isLoading ? 'Backing up…' : 'Back up now'}
            </Button>
            {d.files.slice(0, 3).map((f) => (
              <Button key={f.name} size="small" startIcon={<DownloadRounded />} href={`/api/v1/backup/auto/${encodeURIComponent(f.name)}`}>
                {f.date} ({Math.max(1, Math.round(f.bytes / 1024))} KB)
              </Button>
            ))}
          </Stack>
          <Typography variant="caption" color="text.secondary">Downloads are normal JSON backups — restore them with “Restore from backup”.</Typography>
        </Stack>
      )}
    </SectionCard>
  );
}

function Security() {
  const [change, c] = useChangePasswordMutation();
  const sessions = useSessionsQuery();
  const [logoutAll] = useLogoutAllMutation();
  const toast = useToast();
  const confirm = useConfirm();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const mismatch = f.confirm && f.newPassword !== f.confirm;
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Change password">
          <Stack spacing={2} component="form" onSubmit={(e) => e.preventDefault()}>
            <TextField type="password" label="Current password" autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} />
            <TextField type="password" label="New password" autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} helperText="At least 12 characters with letters and numbers" />
            <TextField type="password" label="Confirm new password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} error={Boolean(mismatch)} helperText={mismatch ? 'Passwords do not match' : ' '} />
            <Button
              type="submit"
              variant="contained"
              sx={{ alignSelf: 'flex-start' }}
              disabled={c.isLoading || !f.currentPassword || f.newPassword.length < 12 || Boolean(mismatch)}
              onClick={() =>
                change({ currentPassword: f.currentPassword, newPassword: f.newPassword })
                  .unwrap()
                  .then(() => (toast('Password changed. Other sessions were signed out.'), setF({ currentPassword: '', newPassword: '', confirm: '' })))
                  .catch((e) => toast(errorMessage(e), 'error'))
              }
            >
              Update password
            </Button>
          </Stack>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Active sessions">
          {sessions.isError ? (
            <ErrorState error={sessions.error} />
          ) : (
            <List dense>
              {(sessions.data ?? []).map((s) => (
                <ListItem key={s.id}>
                  <ListItemText primary={s.current ? 'This device' : 'Other device'} secondary={`Signed in ${fmtDateTime(s.createdAt)} · last seen ${fmtDateTime(s.lastSeenAt)}`} />
                </ListItem>
              ))}
            </List>
          )}
          <Button color="error" onClick={async () => (await confirm({ title: 'Sign out everywhere?', description: 'All sessions, including this one, will end.', confirmLabel: 'Sign out all', danger: true })) && logoutAll().then(() => window.location.assign('/login'))}>
            Sign out of all sessions
          </Button>
        </SectionCard>
      </Grid>
    </Grid>
  );
}

export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'profile';
  const q = useSettingsQuery();
  return (
    <Box>
      <PageHeader eyebrow="Settings" title="Settings" />
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      <Tabs value={tab} onChange={(_, v) => setParams({ tab: v })} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2 }}>
        <Tab value="profile" label="Profile" />
        <Tab value="targets" label="Targets & scoring" />
        <Tab value="dashboard" label="Dashboard" />
        <Tab value="notifications" label="Notifications" />
        <Tab value="data" label="Data & backup" />
        <Tab value="security" label="Security" />
      </Tabs>
      {tab === 'profile' && <Profile />}
      {tab === 'targets' && (
        <Stack spacing={2}>
          <PlannerPrefs />
          <Targets />
        </Stack>
      )}
      {tab === 'dashboard' && <Widgets />}
      {tab === 'notifications' && <Notifications />}
      {tab === 'data' && <Data />}
      {tab === 'security' && <Security />}
    </Box>
  );
}
