import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import MenuRounded from '@mui/icons-material/MenuRounded';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import NotificationsRounded from '@mui/icons-material/NotificationsRounded';
import DarkModeRounded from '@mui/icons-material/DarkModeRounded';
import LightModeRounded from '@mui/icons-material/LightModeRounded';
import TimerRounded from '@mui/icons-material/TimerRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import KeyboardRounded from '@mui/icons-material/KeyboardRounded';
import { AnimatePresence, motion } from 'framer-motion';
import { NAV, ALL_NAV } from './nav';
import { CommandPalette } from './CommandPalette';
import { QuickAdd } from './QuickAdd';
import { NowButton, useBlockReminders } from './NowButton';
import { ErrorBoundary } from './ui';
import { api } from '../api/base';
import { useActiveSessionQuery, useLogoutMutation, useMeQuery, useNotificationsQuery, useSettingsQuery } from '../api/endpoints';
import { clock, fmtLongDay, todayIso } from '../lib/format';
import { openQuickAdd, setPalette, setThemePref, toggleSidebar, useAppDispatch, useAppSelector } from '../store';
import { ShortcutsDialog } from './ShortcutsDialog';

const FULL = 248;
const MINI = 76;

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1.25} sx={{ px: collapsed ? 0 : 1, justifyContent: collapsed ? 'center' : 'flex-start' }}>
      <Box component="img" src="/favicon.svg" alt="" sx={{ width: 32, height: 32, borderRadius: 2 }} />
      {!collapsed && (
        <Box>
          <Typography sx={{ fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1 }}>LevelUp OS</Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ lineHeight: 1.2, fontSize: 11, display: 'block' }}>
            Become better every day
          </Typography>
        </Box>
      )}
    </Stack>
  );
}

function SideNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const theme = useTheme();
  return (
    <Box component="nav" aria-label="Main" sx={{ px: 1.25, pb: 2, overflowY: 'auto', flex: 1 }}>
      {NAV.map((sec) => (
        <List
          key={sec.section}
          dense
          subheader={
            collapsed ? (
              <Divider sx={{ my: 1 }} />
            ) : (
              <ListSubheader disableSticky sx={{ bgcolor: 'transparent', lineHeight: '28px', fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', mt: 1 }}>
                {sec.section}
              </ListSubheader>
            )
          }
        >
          {sec.items.map((item) => (
            <Tooltip key={item.to} title={collapsed ? item.label : ''} placement="right">
              <ListItemButton
                component={NavLink}
                to={item.to}
                onClick={onNavigate}
                sx={{
                  my: 0.25,
                  minHeight: 40,
                  justifyContent: collapsed ? 'center' : 'flex-start',
                  color: 'text.secondary',
                  '&.active': { bgcolor: alpha(theme.palette.primary.main, 0.14), color: 'primary.main', '& .MuiListItemIcon-root': { color: 'primary.main' } },
                  '&:hover': { color: 'text.primary' },
                }}
              >
                <ListItemIcon sx={{ minWidth: collapsed ? 0 : 36, color: 'inherit', '& svg': { fontSize: 20 } }}>{item.icon}</ListItemIcon>
                {!collapsed && <ListItemText primary={item.label} slotProps={{ primary: { fontWeight: 600, fontSize: 14 } }} />}
              </ListItemButton>
            </Tooltip>
          ))}
        </List>
      ))}
    </Box>
  );
}

function FocusChip() {
  const { data } = useActiveSessionQuery(undefined, { pollingInterval: 60_000 });
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now());
  const fetchedAt = useRef(Date.now());
  useEffect(() => {
    fetchedAt.current = Date.now();
  }, [data]);
  useEffect(() => {
    if (!data || data.status !== 'ACTIVE') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [data]);
  if (!data) return null;
  const secs = data.elapsedSeconds + (data.status === 'ACTIVE' ? Math.floor((now - fetchedAt.current) / 1000) : 0);
  return (
    <Chip
      icon={<TimerRounded />}
      color={data.status === 'ACTIVE' ? 'success' : 'warning'}
      label={`${clock(secs)}${data.status === 'PAUSED' ? ' · paused' : ''}`}
      onClick={() => navigate('/focus')}
      sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}
      aria-label="Open focus timer"
    />
  );
}

function Notifications() {
  const { data = [] } = useNotificationsQuery(undefined, { pollingInterval: 5 * 60_000 });
  const settings = useSettingsQuery();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const navigate = useNavigate();
  const notified = useRef(new Set<string>());
  // Optional browser notifications (opt-in in Settings); each reminder fires once per session.
  useEffect(() => {
    if (!settings.data?.preferences.browserNotifications || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    data.forEach((n) => {
      if (notified.current.has(n.id)) return;
      notified.current.add(n.id);
      new Notification('LevelUp OS', { body: n.title, tag: n.id });
    });
  }, [data, settings.data?.preferences.browserNotifications]);
  return (
    <>
      <Tooltip title="Reminders">
        <IconButton aria-label={`Reminders (${data.length})`} onClick={(e) => setAnchor(e.currentTarget)}>
          <Badge badgeContent={data.length} color="error" max={9}>
            <NotificationsRounded />
          </Badge>
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} slotProps={{ paper: { sx: { width: 340, maxWidth: '90vw' } } }}>
        <Typography variant="subtitle2" sx={{ px: 2, py: 1 }}>
          Reminders
        </Typography>
        <Divider />
        {data.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 2 }}>
            You are all caught up.
          </Typography>
        )}
        {data.map((n) => (
          <MenuItem
            key={n.id}
            onClick={() => {
              setAnchor(null);
              navigate(n.href);
            }}
            sx={{ whiteSpace: 'normal', alignItems: 'flex-start', gap: 1.5, py: 1.25 }}
          >
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', mt: 0.8, flexShrink: 0, bgcolor: n.severity === 'error' ? 'error.main' : n.severity === 'warning' ? 'warning.main' : 'info.main' }} />
            <Typography variant="body2">{n.title}</Typography>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

const pageVariants = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 } };

export function AppShell({ children }: { children?: ReactNode }) {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const collapsed = useAppSelector((s) => s.ui.sidebarCollapsed) && desktop;
  const themePref = useAppSelector((s) => s.ui.themePref);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [profileAnchor, setProfileAnchor] = useState<HTMLElement | null>(null);
  const me = useMeQuery();
  const [logout] = useLogoutMutation();
  const width = collapsed ? MINI : FULL;
  const tz = me.data?.user.timezone ?? 'Asia/Kolkata';
  useBlockReminders(tz);

  // Keyboard shortcuts: Ctrl/⌘+K palette, "n" new task, "g x" navigation, "?" help.
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        dispatch(setPalette(true));
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (Date.now() - pendingG < 1200) {
        const item = ALL_NAV.find((n) => n.shortcut === `g ${e.key}`);
        pendingG = 0;
        if (item) {
          e.preventDefault();
          navigate(item.to);
        }
        return;
      }
      if (e.key === 'g') pendingG = Date.now();
      else if (e.key === 'n') {
        e.preventDefault();
        dispatch(openQuickAdd('task'));
      } else if (e.key === '/') {
        e.preventDefault();
        dispatch(setPalette(true));
      } else if (e.key === '?') setShortcutsOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch, navigate]);

  const drawer = (
    <Stack sx={{ height: '100%', bgcolor: 'sidebar', borderRight: 1, borderColor: 'divider' }}>
      <Toolbar sx={{ px: 1.5, minHeight: 64 }}>
        <Brand collapsed={collapsed} />
      </Toolbar>
      <SideNav collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
      {desktop && (
        <Box sx={{ p: 1.25, borderTop: 1, borderColor: 'divider' }}>
          <Button fullWidth size="small" color="inherit" onClick={() => dispatch(toggleSidebar())} startIcon={collapsed ? undefined : <ChevronLeftRounded />} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} sx={{ color: 'text.secondary', minWidth: 0 }}>
            {collapsed ? <ChevronRightRounded /> : 'Collapse'}
          </Button>
        </Box>
      )}
    </Stack>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh' }}>
      <Box component="a" href="#main" sx={{ position: 'absolute', left: -9999, '&:focus': { left: 8, top: 8, zIndex: 2000, bgcolor: 'primary.main', color: '#fff', p: 1, borderRadius: 1 } }}>
        Skip to content
      </Box>
      {desktop ? (
        <Drawer variant="permanent" sx={{ width, flexShrink: 0, transition: 'width 200ms', '& .MuiDrawer-paper': { width, transition: 'width 200ms', overflowX: 'hidden' } }}>
          {drawer}
        </Drawer>
      ) : (
        <Drawer variant="temporary" open={mobileOpen} onClose={() => setMobileOpen(false)} ModalProps={{ keepMounted: true }} sx={{ '& .MuiDrawer-paper': { width: FULL } }}>
          {drawer}
        </Drawer>
      )}
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <AppBar position="sticky" color="transparent" elevation={0} sx={{ backdropFilter: 'blur(12px)', bgcolor: alpha(theme.palette.background.default, 0.82), borderBottom: 1, borderColor: 'divider' }}>
          <Toolbar sx={{ gap: 1, minHeight: { xs: 60, md: 64 } }}>
            {!desktop && (
              <IconButton edge="start" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
                <MenuRounded />
              </IconButton>
            )}
            <Button
              onClick={() => dispatch(setPalette(true))}
              startIcon={<SearchRounded />}
              color="inherit"
              sx={{ color: 'text.secondary', border: 1, borderColor: 'divider', px: 1.5, justifyContent: 'flex-start', width: { xs: 'auto', sm: 320 }, minWidth: 0 }}
              aria-label="Search (Ctrl+K)"
            >
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' }, flex: 1, textAlign: 'left' }}>
                Search or jump to…
              </Box>
              <Chip size="small" label="Ctrl K" variant="outlined" sx={{ display: { xs: 'none', sm: 'flex' }, height: 22, fontSize: 11 }} />
            </Button>
            <Typography variant="body2" color="text.secondary" sx={{ display: { xs: 'none', lg: 'block' }, ml: 1 }}>
              {fmtLongDay(todayIso(tz))}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <FocusChip />
            <NowButton />
            <Tooltip title="Quick add (n)">
              <Button variant="contained" size="small" startIcon={<AddRounded />} onClick={() => dispatch(openQuickAdd('task'))} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
                New
              </Button>
            </Tooltip>
            <IconButton aria-label="Quick add task" onClick={() => dispatch(openQuickAdd('task'))} sx={{ display: { xs: 'inline-flex', sm: 'none' } }}>
              <AddRounded />
            </IconButton>
            <Notifications />
            <Tooltip title={themePref === 'dark' ? 'Light theme' : 'Dark theme'}>
              <IconButton aria-label="Toggle theme" onClick={() => dispatch(setThemePref(theme.palette.mode === 'dark' ? 'light' : 'dark'))}>
                {theme.palette.mode === 'dark' ? <LightModeRounded /> : <DarkModeRounded />}
              </IconButton>
            </Tooltip>
            <IconButton aria-label="Account menu" onClick={(e) => setProfileAnchor(e.currentTarget)}>
              <Avatar sx={{ width: 32, height: 32, bgcolor: 'primary.main', fontSize: 14, fontWeight: 700 }}>{me.data?.user.name?.[0] ?? 'A'}</Avatar>
            </IconButton>
            <Menu anchorEl={profileAnchor} open={Boolean(profileAnchor)} onClose={() => setProfileAnchor(null)}>
              <Box sx={{ px: 2, py: 1 }}>
                <Typography variant="subtitle2">{me.data?.user.name}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {me.data?.user.email}
                </Typography>
              </Box>
              <Divider />
              <MenuItem
                onClick={() => {
                  setProfileAnchor(null);
                  navigate('/settings');
                }}
              >
                Settings
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setProfileAnchor(null);
                  setShortcutsOpen(true);
                }}
              >
                <KeyboardRounded fontSize="small" sx={{ mr: 1 }} /> Keyboard shortcuts
              </MenuItem>
              <MenuItem
                onClick={async () => {
                  setProfileAnchor(null);
                  await logout().unwrap().catch(() => undefined);
                  dispatch(api.util.resetApiState());
                  navigate('/login');
                }}
              >
                <LogoutRounded fontSize="small" sx={{ mr: 1 }} /> Sign out
              </MenuItem>
            </Menu>
          </Toolbar>
        </AppBar>
        <Box component="main" id="main" tabIndex={-1} sx={{ flex: 1, p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1480, width: '100%', mx: 'auto', outline: 'none' }}>
          <ErrorBoundary key={location.pathname}>
            <AnimatePresence mode="wait">
              <motion.div key={location.pathname} variants={pageVariants} initial="initial" animate="animate" exit="exit" transition={{ duration: 0.18 }}>
                {children ?? <Outlet />}
              </motion.div>
            </AnimatePresence>
          </ErrorBoundary>
        </Box>
      </Box>
      <CommandPalette />
      <QuickAdd />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </Box>
  );
}
