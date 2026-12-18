import { Component, createContext, useCallback, useContext, useMemo, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  LinearProgress,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  Typography,
  type ChipProps,
  type SxProps,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import ErrorOutlineRounded from '@mui/icons-material/ErrorOutlineRounded';
import RefreshRounded from '@mui/icons-material/RefreshRounded';
import { motion } from 'framer-motion';
import { errorMessage } from '../api/base';
import { humanize } from '../lib/format';

/* ───────────── layout ───────────── */
export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'flex-end' }} justifyContent="space-between" sx={{ mb: 3 }}>
      <Box sx={{ minWidth: 0 }}>
        {eyebrow && (
          <Typography variant="overline" color="primary" sx={{ display: 'block', lineHeight: 1.6 }}>
            {eyebrow}
          </Typography>
        )}
        <Typography variant="h1" component="h1">
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 760 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
          {actions}
        </Stack>
      )}
    </Stack>
  );
}

export function SectionCard({ title, action, children, sx, subtitle, dense }: { title?: ReactNode; action?: ReactNode; children: ReactNode; sx?: SxProps; subtitle?: ReactNode; dense?: boolean }) {
  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', ...sx }}>
      {(title || action) && (
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2.5, pt: 2, pb: dense ? 0.5 : 1, gap: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            {typeof title === 'string' ? (
              <Typography variant="h4" component="h2">
                {title}
              </Typography>
            ) : (
              title
            )}
            {subtitle && (
              <Typography variant="caption" color="text.secondary">
                {subtitle}
              </Typography>
            )}
          </Box>
          {action}
        </Stack>
      )}
      <CardContent sx={{ pt: title ? 1 : 2.5, px: 2.5, flex: 1, '&:last-child': { pb: 2.5 } }}>{children}</CardContent>
    </Card>
  );
}

export function StatCard({ label, value, hint, icon, color = 'primary', progress, onClick }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; color?: 'primary' | 'success' | 'warning' | 'error' | 'info'; progress?: number; onClick?: () => void }) {
  const theme = useTheme();
  const c = theme.palette[color].main;
  return (
    <Card
      component={motion.div}
      whileHover={onClick ? { y: -2 } : undefined}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e: React.KeyboardEvent) => onClick && (e.key === 'Enter' || e.key === ' ') && onClick()}
      sx={{ p: 2.25, cursor: onClick ? 'pointer' : 'default', height: '100%' }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            {label}
          </Typography>
          <Typography sx={{ fontSize: '1.65rem', fontWeight: 750, lineHeight: 1.2, mt: 0.5, fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
          {hint && (
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.25 }}>
              {hint}
            </Typography>
          )}
        </Box>
        {icon && <Box sx={{ width: 40, height: 40, borderRadius: 2.5, display: { xs: 'none', sm: 'grid' }, placeItems: 'center', bgcolor: alpha(c, 0.14), color: c, flexShrink: 0 }}>{icon}</Box>}
      </Stack>
      {progress !== undefined && <LinearProgress variant="determinate" value={Math.min(100, progress)} color={color} sx={{ mt: 1.5, height: 6 }} aria-label={`${label} progress`} />}
    </Card>
  );
}

export function LabeledProgress({ value, label, color = 'primary' }: { value: number; label?: ReactNode; color?: 'primary' | 'success' | 'warning' | 'error' }) {
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0 }} noWrap>
          {label}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums', ml: 1 }}>
          {Math.round(value)}%
        </Typography>
      </Stack>
      <LinearProgress variant="determinate" value={Math.min(100, value)} color={color} aria-label={typeof label === 'string' ? label : 'progress'} />
    </Box>
  );
}

/* ───────────── states ───────────── */
export function EmptyState({ icon, title, description, action, compact }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <Stack alignItems="center" textAlign="center" spacing={1.25} sx={{ py: compact ? 3 : 6, px: 2, color: 'text.secondary' }}>
      {icon && <Box sx={{ fontSize: compact ? 32 : 44, color: 'primary.main', opacity: 0.85, '& svg': { fontSize: 'inherit' } }}>{icon}</Box>}
      <Typography variant="h4" color="text.primary">
        {title}
      </Typography>
      {description && (
        <Typography variant="body2" sx={{ maxWidth: 440 }}>
          {description}
        </Typography>
      )}
      {action && <Box sx={{ pt: 1 }}>{action}</Box>}
    </Stack>
  );
}

export function ErrorState({ error, onRetry, title = 'Could not load this' }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <Alert
      severity="error"
      icon={<ErrorOutlineRounded />}
      action={
        onRetry && (
          <Button color="inherit" size="small" startIcon={<RefreshRounded />} onClick={onRetry}>
            Retry
          </Button>
        )
      }
      sx={{ my: 2 }}
    >
      <strong>{title}.</strong> {errorMessage(error)}
    </Alert>
  );
}

export function LoadingCards({ count = 4, height = 120 }: { count?: number; height?: number }) {
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: `repeat(${Math.min(count, 4)}, 1fr)` } }} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} variant="rounded" height={height} sx={{ borderRadius: 3 }} />
      ))}
    </Box>
  );
}

export function LoadingList({ rows = 5 }: { rows?: number }) {
  return (
    <Stack spacing={1} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} variant="rounded" height={48} sx={{ borderRadius: 2 }} />
      ))}
    </Stack>
  );
}

/** Render loading / error / empty / data states consistently. */
export function QueryState<T>({ q, children, empty, loading, isEmpty }: { q: { data?: T; isLoading: boolean; isError: boolean; error?: unknown; refetch: () => unknown }; children: (data: T) => ReactNode; empty?: ReactNode; loading?: ReactNode; isEmpty?: (d: T) => boolean }) {
  if (q.isLoading) return <>{loading ?? <LoadingList />}</>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.data === undefined) return null;
  const emptyNow = isEmpty ? isEmpty(q.data) : Array.isArray(q.data) && q.data.length === 0;
  if (emptyNow && empty) return <>{empty}</>;
  return <>{children(q.data)}</>;
}

/* ───────────── chips ───────────── */
const STATUS_COLOR: Record<string, ChipProps['color']> = {
  NOT_STARTED: 'default',
  LEARNING: 'info',
  COMPLETED: 'success',
  MASTERED: 'primary',
  ATTEMPTED: 'warning',
  SOLVED: 'success',
  TODO: 'default',
  BACKLOG: 'default',
  IN_PROGRESS: 'info',
  DONE: 'success',
  CANCELLED: 'default',
  SAVED: 'default',
  APPLIED: 'info',
  SCREENING: 'primary',
  INTERVIEW: 'warning',
  OFFER: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
  DRAFT: 'warning',
  REVIEWED: 'success',
  ACTIVE: 'success',
  PAUSED: 'warning',
  IDEA: 'default',
  ARCHIVED: 'default',
  PENDING: 'default',
  SKIPPED: 'default',
  PASSED: 'success',
  FAILED: 'error',
  OPEN: 'default',
  EASY: 'success',
  MEDIUM: 'warning',
  HARD: 'error',
  ABANDONED: 'default',
};
export function StatusChip({ value, label, size = 'small', ...rest }: { value: string; label?: string } & Omit<ChipProps, 'color' | 'label'>) {
  const color = STATUS_COLOR[value] ?? 'default';
  return <Chip size={size} color={color} variant={color === 'default' ? 'outlined' : 'filled'} label={label ?? humanize(value)} {...rest} sx={{ ...(color !== 'default' ? { bgcolor: (t) => alpha(t.palette[color as 'primary'].main, 0.16), color: `${color}.main` } : {}), ...rest.sx }} />;
}
const PRIORITY_COLOR: Record<string, 'default' | 'info' | 'warning' | 'error'> = { LOW: 'default', MEDIUM: 'info', HIGH: 'warning', URGENT: 'error' };
export function PriorityChip({ value }: { value: string | null | undefined }) {
  if (!value) return null;
  const color = PRIORITY_COLOR[value] ?? 'default';
  return (
    <Chip
      size="small"
      variant="outlined"
      label={humanize(value)}
      sx={{ height: 22, fontSize: 11, ...(color !== 'default' ? { color: `${color}.main`, borderColor: (t) => alpha(t.palette[color].main, 0.5) } : {}) }}
    />
  );
}

/* ───────────── toasts ───────────── */
type Toast = { id: number; message: string; severity: 'success' | 'error' | 'info' | 'warning'; action?: { label: string; onClick: () => void } };
const ToastCtx = createContext<(m: string, s?: Toast['severity'], action?: Toast['action']) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Toast[]>([]);
  const push = useCallback((message: string, severity: Toast['severity'] = 'success', action?: Toast['action']) => {
    setQueue((q) => [...q, { id: Date.now() + Math.random(), message, severity, action }]);
  }, []);
  const current = queue[0];
  const close = () => setQueue((q) => q.slice(1));
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <Snackbar key={current?.id} open={Boolean(current)} autoHideDuration={current?.severity === 'error' ? 6000 : 3000} onClose={(_, r) => r !== 'clickaway' && close()} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {current ? (
          <Alert
            severity={current.severity}
            variant="filled"
            onClose={close}
            sx={{ minWidth: 280, alignItems: 'center' }}
            action={
              current.action ? (
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => {
                    current.action!.onClick();
                    close();
                  }}
                >
                  {current.action.label}
                </Button>
              ) : undefined
            }
          >
            {current.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </ToastCtx.Provider>
  );
}

/* ───────────── confirm dialog ───────────── */
interface ConfirmOpts {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  typeToConfirm?: string;
}
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => {
    setTyped('');
    setState({ ...o, resolve });
  }), []);
  const done = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const ready = !state?.typeToConfirm || typed === state.typeToConfirm;
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Dialog open={Boolean(state)} onClose={() => done(false)} maxWidth="xs" fullWidth aria-labelledby="confirm-title">
        <DialogTitle id="confirm-title">{state?.title}</DialogTitle>
        <DialogContent>
          {state?.description && <DialogContentText component="div">{state.description}</DialogContentText>}
          {state?.typeToConfirm && (
            <TextField
              autoFocus
              sx={{ mt: 2 }}
              label={`Type ${state.typeToConfirm} to confirm`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => done(false)}>Cancel</Button>
          <Button variant="contained" color={state?.danger ? 'error' : 'primary'} disabled={!ready} onClick={() => done(true)} autoFocus={!state?.typeToConfirm}>
            {state?.confirmLabel ?? 'Confirm'}
          </Button>
        </DialogActions>
      </Dialog>
    </ConfirmCtx.Provider>
  );
}

/* ───────────── error boundary ───────────── */
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI error', error.message, info.componentStack?.split('\n')[1]);
  }
  override render() {
    if (this.state.error) {
      return (
        this.props.fallback ?? (
          <Box sx={{ p: 4 }}>
            <Alert
              severity="error"
              action={
                <Button color="inherit" onClick={() => this.setState({ error: null })}>
                  Try again
                </Button>
              }
            >
              <strong>This screen hit an unexpected error.</strong> Your data is safe. {this.state.error.message}
            </Alert>
          </Box>
        )
      );
    }
    return this.props.children;
  }
}

/* ───────────── motion ───────────── */
export function FadeIn({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay, ease: 'easeOut' }}>
      {children}
    </motion.div>
  );
}

export function useDisclosure(initial = false) {
  const [open, setOpen] = useState(initial);
  return useMemo(() => ({ open, onOpen: () => setOpen(true), onClose: () => setOpen(false), toggle: () => setOpen((o) => !o) }), [open]);
}
