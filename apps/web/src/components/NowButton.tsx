import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Divider, MenuItem, Popover, Stack, Typography } from '@mui/material';
import BoltRounded from '@mui/icons-material/BoltRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import { useNowQuery, useSettingsQuery, useStartSessionMutation, useTasksQuery } from '../api/endpoints';
import type { NowTask } from '../api/types';
import { errorMessage } from '../api/base';
import { useToast } from './ui';
import { todayIso } from '../lib/format';

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Top-bar answer to "what should I do right now?". */
export function NowButton() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const q = useNowQuery(undefined, { pollingInterval: 60_000, skip: !anchor });
  const [start, s] = useStartSessionMutation();
  const navigate = useNavigate();
  const toast = useToast();
  const close = () => setAnchor(null);
  const go = (href: string) => {
    close();
    navigate(href);
  };
  const startTask = async (t: NowTask) => {
    try {
      await start({ kind: 'FOCUS', taskId: t.id, topicId: t.topicId, label: t.title, ...(t.category ? { category: t.category } : {}), plannedMinutes: t.estimatedMinutes ?? null }).unwrap();
      close();
      navigate('/focus');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const d = q.data;
  return (
    <>
      <Button size="small" variant="outlined" color="secondary" startIcon={<BoltRounded />} onClick={(e) => setAnchor(e.currentTarget)} aria-label="What should I do now" sx={{ minWidth: 0 }}>
        <Box component="span" sx={{ display: { xs: 'none', md: 'inline' } }}>
          Now
        </Box>
      </Button>
      <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={close} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { width: 360, maxWidth: '92vw', p: 2 } } }}>
        <Box data-testid="now-panel">
          {!d ? (
            <Typography variant="body2" color="text.secondary">
              {q.isError ? 'Could not load — try again.' : 'Thinking…'}
            </Typography>
          ) : d.mode === 'current' || d.mode === 'next' ? (
            <Stack spacing={1.25}>
              <Typography variant="overline" color={d.mode === 'current' ? 'success.main' : 'warning.main'}>
                {d.mode === 'current' ? `Now · ${d.endsInMinutes} min left in this block` : `Starts in ${d.startsInMinutes} min`}
              </Typography>
              <Typography variant="h6" sx={{ lineHeight: 1.3 }}>
                {d.task.title}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {hhmm(d.task.plannedStart)} · {d.task.estimatedMinutes ?? 30} min{d.missed ? ` · ${d.missed} earlier block${d.missed > 1 ? 's' : ''} missed` : ''}
              </Typography>
              <Stack direction="row" spacing={1}>
                <Button variant="contained" startIcon={<PlayArrowRounded />} disabled={s.isLoading} onClick={() => void startTask(d.task)}>
                  Start focus
                </Button>
                <Button onClick={() => go('/today')}>Open today</Button>
              </Stack>
              {d.mode === 'current' && d.next && (
                <Typography variant="caption" color="text.secondary">
                  Next: {d.next.title} at {hhmm(d.next.plannedStart)}
                </Typography>
              )}
            </Stack>
          ) : (
            <Stack spacing={1.25}>
              <Typography variant="overline" color="primary.main">
                {d.planned ? 'Free slot — best use of it' : 'No plan for today yet'}
              </Typography>
              {d.action ? (
                <>
                  <Typography variant="h6" sx={{ lineHeight: 1.3 }}>
                    {d.action.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {d.action.why} · ~{d.action.minutes} min
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <Button variant="contained" onClick={() => go(d.action!.href)}>
                      Do it
                    </Button>
                    {!d.planned && <Button onClick={() => go('/today')}>Plan my day</Button>}
                  </Stack>
                </>
              ) : (
                <Typography variant="body2">You are all caught up. Start a focus session on anything you like.</Typography>
              )}
              {d.next && d.startsInMinutes !== null && (
                <Typography variant="caption" color="text.secondary">
                  Next block: {d.next.title} at {hhmm(d.next.plannedStart)} (in {d.startsInMinutes} min)
                </Typography>
              )}
              {d.alternatives.length > 0 && (
                <>
                  <Divider />
                  <Typography variant="caption" color="text.secondary">
                    Or
                  </Typography>
                  {d.alternatives.map((a) => (
                    <MenuItem key={a.key} dense onClick={() => go(a.href)} sx={{ whiteSpace: 'normal', borderRadius: 1 }}>
                      {a.title}
                    </MenuItem>
                  ))}
                </>
              )}
            </Stack>
          )}
          <Divider sx={{ my: 1.5 }} />
          <Button size="small" fullWidth onClick={() => go('/readiness')}>
            Open mission control
          </Button>
        </Box>
      </Popover>
    </>
  );
}

/**
 * Plan-block reminders: when a planned block of today's plan starts, show a toast (and a desktop
 * notification if enabled in Settings → Notifications). Each block fires once per page load.
 */
export function useBlockReminders(tz: string | undefined) {
  const today = todayIso(tz);
  const tasks = useTasksQuery({ from: today, to: today, includeDone: true }, { pollingInterval: 5 * 60_000 });
  const settings = useSettingsQuery();
  const toast = useToast();
  const fired = useRef(new Set<string>());
  const desktop = Boolean(settings.data?.preferences.browserNotifications);
  useEffect(() => {
    const check = () => {
      const now = Date.now();
      for (const t of tasks.data ?? []) {
        if (!t.plannedStart || (t.status !== 'TODO' && t.status !== 'IN_PROGRESS') || fired.current.has(t.id)) continue;
        const at = new Date(t.plannedStart).getTime();
        if (at > now + 60_000) continue; // not yet (fires up to 1 min early)
        fired.current.add(t.id);
        if (now - at > 5 * 60_000) continue; // already past when we loaded — stay quiet
        toast(`⏰ Time for: ${t.title}`, 'info');
        if (desktop && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('LevelUp OS — next block', { body: `${t.title} (${t.estimatedMinutes ?? 30} min)`, tag: `block-${t.id}` });
        }
      }
    };
    check();
    const id = setInterval(check, 30_000);
    return () => clearInterval(id);
  }, [tasks.data, desktop, toast]);
}
