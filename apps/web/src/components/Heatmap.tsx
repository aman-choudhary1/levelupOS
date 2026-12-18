import { useMemo } from 'react';
import { Box, Stack, Tooltip, Typography, useTheme } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { weekdayOf } from '@levelup/shared';
import { fmtDate, minutesLabel } from '../lib/format';

/**
 * GitHub-style activity heatmap built from real daily minutes.
 * Pure CSS grid (keyboard/screen-reader friendly), weeks as columns.
 */
export function Heatmap({ days, target = 60 }: { days: { date: string; minutes: number }[]; target?: number }) {
  const theme = useTheme();
  const base = theme.palette.success.main;
  const empty = theme.palette.mode === 'dark' ? 'rgba(148,163,184,0.10)' : 'rgba(23,32,51,0.06)';
  const weeks = useMemo(() => {
    if (!days.length) return [];
    const pad = (weekdayOf(days[0].date) + 6) % 7; // Monday-first
    const cells: ({ date: string; minutes: number } | null)[] = [...Array(pad).fill(null), ...days];
    const out: (typeof cells)[] = [];
    for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
    return out;
  }, [days]);
  const level = (m: number) => (m <= 0 ? 0 : m < target * 0.25 ? 1 : m < target * 0.6 ? 2 : m < target ? 3 : 4);
  const color = (l: number) => (l === 0 ? empty : alpha(base, [0, 0.28, 0.5, 0.75, 1][l]));
  const total = days.reduce((s, d) => s + d.minutes, 0);
  const active = days.filter((d) => d.minutes > 0).length;

  return (
    <Box>
      <Box sx={{ overflowX: 'auto', pb: 1 }} aria-label={`Activity heatmap: ${active} active days, ${minutesLabel(total)} total`} role="img">
        <Stack direction="row" spacing="3px" sx={{ width: 'max-content' }}>
          {weeks.map((w, i) => (
            <Stack key={i} spacing="3px">
              {w.map((d, j) =>
                d ? (
                  <Tooltip key={d.date} title={`${fmtDate(d.date)} · ${minutesLabel(d.minutes)}`} disableInteractive>
                    <Box sx={{ width: 12, height: 12, borderRadius: '3px', bgcolor: color(level(d.minutes)) }} />
                  </Tooltip>
                ) : (
                  <Box key={`e${j}`} sx={{ width: 12, height: 12 }} />
                ),
              )}
            </Stack>
          ))}
        </Stack>
      </Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 0.5 }}>
        <Typography variant="caption" color="text.secondary">
          {active} active days · {minutesLabel(total)}
        </Typography>
        <Stack direction="row" alignItems="center" spacing="3px">
          <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>
            Less
          </Typography>
          {[0, 1, 2, 3, 4].map((l) => (
            <Box key={l} sx={{ width: 10, height: 10, borderRadius: '2px', bgcolor: color(l) }} />
          ))}
          <Typography variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>
            More
          </Typography>
        </Stack>
      </Stack>
    </Box>
  );
}
