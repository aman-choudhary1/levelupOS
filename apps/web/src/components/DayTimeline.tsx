import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Box, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CloseRounded from '@mui/icons-material/CloseRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import DragIndicatorRounded from '@mui/icons-material/DragIndicatorRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import { toClock } from '@levelup/shared';
import { minutesLabel } from '../lib/format';

export interface TimelineBlock {
  id: string;
  title: string;
  start: number;
  minutes: number;
  tone: 'deep' | 'light' | 'fixed' | 'done';
  subtitle?: string | null;
  badge?: string | null;
  locked?: boolean;
}
export interface TrayItem {
  id: string;
  title: string;
  minutes: number;
  tone: 'deep' | 'light';
  note?: string | null;
}

const SNAP = 5;
const MIN_LEN = 10;
const snap = (m: number) => Math.round(m / SNAP) * SNAP;
const TRAY_MIME = 'application/x-levelup-tray';

/** Blocks whose time ranges overlap another block. */
export function findConflicts(blocks: Pick<TimelineBlock, 'id' | 'start' | 'minutes'>[]): Set<string> {
  const out = new Set<string>();
  const s = [...blocks].sort((a, b) => a.start - b.start);
  for (let i = 0; i < s.length; i++)
    for (let j = i + 1; j < s.length && s[j].start < s[i].start + s[i].minutes; j++) {
      out.add(s[i].id);
      out.add(s[j].id);
    }
  return out;
}

/** First free start (snapped) at or after `from` where `minutes` fits; null if none. */
export function firstFreeSlot(blocks: Pick<TimelineBlock, 'start' | 'minutes'>[], minutes: number, from: number, to: number, gap = 0): number | null {
  for (let s = snap(from); s + minutes <= to; s += SNAP) {
    if (blocks.every((b) => s + minutes + gap <= b.start || s >= b.start + b.minutes + gap)) return s;
  }
  return null;
}

/**
 * Vertical, calendar-style day timeline with drag-to-move, drag-to-resize,
 * a drop target for tray items, energy shading and full keyboard support.
 */
export function DayTimeline({
  blocks,
  dayStart,
  dayEnd,
  onChange,
  onRemove,
  onDropTray,
  onOpen,
  nowMinute,
  energy,
  peakHours = [],
  pxPerMin = 1.15,
  maxHeight = 560,
  empty,
}: {
  blocks: TimelineBlock[];
  dayStart: number;
  dayEnd: number;
  onChange: (id: string, start: number, minutes: number) => void;
  onRemove?: (id: string) => void;
  onDropTray?: (trayId: string, start: number) => void;
  onOpen?: (id: string) => void;
  nowMinute?: number | null;
  energy?: number[];
  peakHours?: number[];
  pxPerMin?: number;
  maxHeight?: number;
  empty?: ReactNode;
}) {
  const theme = useTheme();
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; mode: 'move' | 'resize'; y0: number; start0: number; len0: number; start: number; minutes: number } | null>(null);
  const [dropHint, setDropHint] = useState<number | null>(null);
  const firstHour = Math.floor(Math.min(dayStart, ...blocks.map((b) => b.start)) / 60);
  const lastHour = Math.ceil(Math.max(dayEnd, ...blocks.map((b) => b.start + b.minutes)) / 60);
  const top0 = firstHour * 60;
  const bottom = Math.min(24 * 60, lastHour * 60);
  const y = (m: number) => (m - top0) * pxPerMin;
  const conflicts = useMemo(() => findConflicts(blocks.map((b) => (drag?.id === b.id ? { ...b, start: drag.start, minutes: drag.minutes } : b))), [blocks, drag]);

  // Bring the useful part of the day into view (now, or the first block).
  useEffect(() => {
    const target = nowMinute ?? blocks.reduce((m, b) => Math.min(m, b.start), dayStart);
    scroller.current?.scrollTo({ top: Math.max(0, y(target) - 60) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startDrag = (e: React.PointerEvent, b: TimelineBlock, mode: 'move' | 'resize') => {
    if (b.locked || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id: b.id, mode, y0: e.clientY, start0: b.start, len0: b.minutes, start: b.start, minutes: b.minutes });
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    const delta = snap((e.clientY - drag.y0) / pxPerMin);
    if (drag.mode === 'move') {
      const start = Math.min(Math.max(top0, drag.start0 + delta), bottom - drag.len0);
      if (start !== drag.start) setDrag({ ...drag, start });
    } else {
      const minutes = Math.min(Math.max(MIN_LEN, drag.len0 + delta), bottom - drag.start0);
      if (minutes !== drag.minutes) setDrag({ ...drag, minutes });
    }
  };
  const endDrag = (b: TimelineBlock) => {
    if (!drag) return;
    const moved = drag.start !== b.start || drag.minutes !== b.minutes;
    setDrag(null);
    if (moved) onChange(b.id, drag.start, drag.minutes);
    else if (drag.mode === 'move') onOpen?.(b.id);
  };
  const onKey = (e: React.KeyboardEvent, b: TimelineBlock) => {
    if (b.locked) return;
    const step = e.shiftKey ? 15 : SNAP;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const d = e.key === 'ArrowUp' ? -step : step;
      if (e.altKey) onChange(b.id, b.start, Math.min(Math.max(MIN_LEN, b.minutes + d), bottom - b.start));
      else onChange(b.id, Math.min(Math.max(top0, b.start + d), bottom - b.minutes), b.minutes);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && onRemove) {
      e.preventDefault();
      onRemove(b.id);
    } else if (e.key === 'Enter') onOpen?.(b.id);
  };
  const minuteAt = (clientY: number) => {
    const r = grid.current!.getBoundingClientRect();
    return snap(top0 + (clientY - r.top) / pxPerMin);
  };

  const toneColor = (tone: TimelineBlock['tone']) =>
    tone === 'deep' ? theme.palette.primary.main : tone === 'light' ? theme.palette.success.main : tone === 'done' ? theme.palette.text.disabled : theme.palette.text.secondary;

  return (
    <Box ref={scroller} sx={{ maxHeight, overflowY: 'auto', overflowX: 'hidden', borderRadius: 2, border: 1, borderColor: 'divider', position: 'relative' }}>
      <Box
        ref={grid}
        role="list"
        aria-label="Day timeline. Drag blocks to move them, drag the bottom edge to resize. With a block focused: arrow keys move it, Alt+arrows change its length."
        onDragOver={(e) => {
          if (!onDropTray || !e.dataTransfer.types.includes(TRAY_MIME)) return;
          e.preventDefault();
          setDropHint(minuteAt(e.clientY));
        }}
        onDragLeave={() => setDropHint(null)}
        onDrop={(e) => {
          const id = e.dataTransfer.getData(TRAY_MIME);
          setDropHint(null);
          if (id && onDropTray) {
            e.preventDefault();
            onDropTray(id, Math.max(top0, minuteAt(e.clientY)));
          }
        }}
        sx={{ position: 'relative', height: (bottom - top0) * pxPerMin, ml: '52px', mr: 1 }}
      >
        {/* hour grid with energy shading */}
        {Array.from({ length: (bottom - top0) / 60 }, (_, i) => {
          const h = firstHour + i;
          const e = energy?.[h] ?? 0;
          const outside = h * 60 < dayStart || h * 60 >= dayEnd;
          return (
            <Box key={h} sx={{ position: 'absolute', left: -52, right: -8, top: y(h * 60), height: 60 * pxPerMin, borderTop: 1, borderColor: 'divider', bgcolor: outside ? alpha(theme.palette.text.primary, 0.035) : energy ? alpha(theme.palette.success.main, e * 0.09) : 'transparent', pointerEvents: 'none' }}>
              <Typography variant="caption" color="text.secondary" sx={{ position: 'absolute', left: 6, top: 2, fontVariantNumeric: 'tabular-nums' }}>
                {String(h).padStart(2, '0')}:00
              </Typography>
              {peakHours.includes(h) && (
                <Typography variant="caption" sx={{ position: 'absolute', left: 6, top: 20, color: 'success.main', fontWeight: 800, fontSize: 9, letterSpacing: '0.06em' }}>
                  PEAK
                </Typography>
              )}
            </Box>
          );
        })}
        {nowMinute != null && nowMinute >= top0 && nowMinute <= bottom && (
          <Box sx={{ position: 'absolute', left: -8, right: 0, top: y(nowMinute), height: 2, bgcolor: 'error.main', zIndex: 3, pointerEvents: 'none', '&::before': { content: '""', position: 'absolute', left: -4, top: -4, width: 10, height: 10, borderRadius: '50%', bgcolor: 'error.main' } }} />
        )}
        {dropHint != null && <Box sx={{ position: 'absolute', left: 0, right: 0, top: y(dropHint), height: 30 * pxPerMin, borderRadius: 1.5, border: 2, borderStyle: 'dashed', borderColor: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.08), pointerEvents: 'none' }} />}

        {blocks.length === 0 && empty && <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', p: 2 }}>{empty}</Box>}

        {blocks.map((b) => {
          const live = drag?.id === b.id ? { start: drag.start, minutes: drag.minutes } : b;
          const c = toneColor(b.tone);
          const bad = conflicts.has(b.id);
          const h = Math.max(18, live.minutes * pxPerMin - 2);
          const compact = h < 40;
          return (
            <Box
              key={b.id}
              role="listitem"
              tabIndex={0}
              aria-label={`${b.title}, ${toClock(live.start)} to ${toClock(live.start + live.minutes)}${b.locked ? ', fixed' : ''}${bad ? ', overlaps another block' : ''}`}
              onKeyDown={(e) => onKey(e, b)}
              onPointerDown={(e) => startDrag(e, b, 'move')}
              onPointerMove={moveDrag}
              onPointerUp={() => endDrag(b)}
              onPointerCancel={() => setDrag(null)}
              sx={{
                position: 'absolute',
                left: 4,
                right: 4,
                top: y(live.start) + 1,
                height: h,
                zIndex: drag?.id === b.id ? 5 : 2,
                borderRadius: 1.5,
                px: 1,
                py: compact ? 0 : 0.5,
                overflow: 'hidden',
                cursor: b.locked ? 'default' : drag?.id === b.id ? 'grabbing' : 'grab',
                touchAction: b.locked ? 'auto' : 'none',
                userSelect: 'none',
                bgcolor: bad ? alpha(theme.palette.error.main, 0.22) : alpha(c, b.tone === 'fixed' || b.tone === 'done' ? 0.12 : 0.2),
                border: 1,
                borderColor: bad ? 'error.main' : alpha(c, 0.5),
                borderLeft: 4,
                borderLeftColor: bad ? 'error.main' : c,
                boxShadow: drag?.id === b.id ? 6 : 0,
                opacity: b.tone === 'done' ? 0.6 : 1,
                transition: drag?.id === b.id ? 'none' : 'top 120ms ease, height 120ms ease',
                '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 1 },
                '&:hover .tl-actions': { opacity: 1 },
              }}
            >
              <Stack direction="row" alignItems={compact ? 'center' : 'flex-start'} spacing={0.5} sx={{ height: compact ? '100%' : 'auto' }}>
                {b.locked ? <LockRounded sx={{ fontSize: 14, mt: compact ? 0 : 0.25, color: 'text.disabled' }} /> : <DragIndicatorRounded sx={{ fontSize: 16, mt: compact ? 0 : 0.25, color: 'text.secondary' }} />}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" noWrap sx={{ fontWeight: 600, lineHeight: 1.3, textDecoration: b.tone === 'done' ? 'line-through' : 'none' }} title={b.title}>
                    {compact && <span style={{ opacity: 0.7, marginRight: 6 }}>{toClock(live.start)}</span>}
                    {b.title}
                  </Typography>
                  {!compact && (
                    <Typography variant="caption" color={bad ? 'error.main' : 'text.secondary'} noWrap component="div">
                      {toClock(live.start)}–{toClock(live.start + live.minutes)} · {minutesLabel(live.minutes)}
                      {bad ? ' · overlaps' : b.subtitle ? ` · ${b.subtitle}` : ''}
                    </Typography>
                  )}
                </Box>
                {b.badge && !compact && <Chip size="small" label={b.badge} variant="outlined" sx={{ height: 20, fontSize: 11, display: { xs: 'none', sm: 'flex' } }} />}
                {onRemove && !b.locked && (
                  <IconButton
                    className="tl-actions"
                    size="small"
                    aria-label={`Remove ${b.title} from the plan`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onRemove(b.id)}
                    sx={{ p: 0.25, opacity: { xs: 1, md: 0.4 } }}
                  >
                    <CloseRounded sx={{ fontSize: 16 }} />
                  </IconButton>
                )}
              </Stack>
              {!b.locked && (
                <Box
                  aria-hidden
                  onPointerDown={(e) => startDrag(e, b, 'resize')}
                  onPointerMove={moveDrag}
                  onPointerUp={() => endDrag(b)}
                  sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, cursor: 'ns-resize', touchAction: 'none', '&:hover': { bgcolor: alpha(c, 0.35) } }}
                />
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/** Unplaced items: drag onto the timeline, or press + to drop into the first free slot. */
export function TimelineTray({ items, onPlace, title = 'Not on the timeline', hint }: { items: TrayItem[]; onPlace: (id: string) => void; title?: string; hint?: string }) {
  const theme = useTheme();
  if (!items.length) return null;
  return (
    <Box>
      <Typography variant="subtitle2">{title}</Typography>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
        {hint ?? 'Drag onto the timeline, or tap + to place in the first free slot.'}
      </Typography>
      <Stack spacing={0.75}>
        {items.map((t) => (
          <Box
            key={t.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(TRAY_MIME, t.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              p: 0.75,
              pl: 1,
              borderRadius: 1.5,
              border: 1,
              borderStyle: 'dashed',
              borderColor: alpha(t.tone === 'deep' ? theme.palette.primary.main : theme.palette.success.main, 0.6),
              cursor: 'grab',
              bgcolor: 'background.paper',
            }}
          >
            <DragIndicatorRounded sx={{ fontSize: 16, color: 'text.secondary' }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" noWrap sx={{ fontWeight: 600 }} title={t.title}>
                {t.title}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {minutesLabel(t.minutes)}
                {t.note ? ` · ${t.note}` : ''}
              </Typography>
            </Box>
            <Tooltip title="Place in first free slot">
              <IconButton size="small" aria-label={`Place ${t.title} in the first free slot`} onClick={() => onPlace(t.id)}>
                <AddRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        ))}
      </Stack>
    </Box>
  );
}
