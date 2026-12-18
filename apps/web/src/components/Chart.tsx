import { useEffect, useRef } from 'react';
import { Box, useTheme } from '@mui/material';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart, HeatmapChart, FunnelChart, RadarChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, CalendarComponent, VisualMapComponent, TitleComponent, DatasetComponent, MarkLineComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';

echarts.use([BarChart, LineChart, PieChart, HeatmapChart, FunnelChart, RadarChart, GridComponent, TooltipComponent, LegendComponent, CalendarComponent, VisualMapComponent, TitleComponent, DatasetComponent, MarkLineComponent, CanvasRenderer]);

export const CHART_COLORS = ['#6366F1', '#14B8A6', '#F59E0B', '#F43F5E', '#38BDF8', '#A855F7', '#84CC16', '#EC4899'];

/**
 * Thin ECharts wrapper: themed, responsive, disposes on unmount and exposes an
 * accessible text summary (charts are aria-hidden; the summary is read instead).
 */
export function Chart({ option, height = 260, summary }: { option: EChartsCoreOption; height?: number; summary: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const theme = useTheme();
  const dark = theme.palette.mode === 'dark';

  useEffect(() => {
    if (!ref.current) return;
    chart.current = echarts.init(ref.current, undefined, { renderer: 'canvas' });
    const ro = new ResizeObserver(() => chart.current?.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const text = theme.palette.text.secondary;
    const grid = dark ? 'rgba(148,163,184,0.12)' : 'rgba(23,32,51,0.08)';
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const merge = (def: Record<string, unknown>, o: unknown) =>
      o === undefined ? undefined : Array.isArray(o) ? o.map((x) => ({ ...def, ...x })) : { ...def, ...(o as Record<string, unknown>) };
    const o = option as Record<string, unknown>;
    chart.current?.setOption(
      {
        color: CHART_COLORS,
        backgroundColor: 'transparent',
        animation: !reduced,
        textStyle: { fontFamily: theme.typography.fontFamily, color: text },
        grid: { left: 8, right: 12, top: 24, bottom: 8, containLabel: true },
        legend: o.legend ? { textStyle: { color: text }, ...(o.legend as object) } : undefined,
        ...option,
        tooltip: {
          backgroundColor: theme.palette.background.paper,
          borderColor: theme.palette.divider,
          textStyle: { color: theme.palette.text.primary },
          ...((o.tooltip as object) ?? {}),
        },
        xAxis: merge({ axisLine: { lineStyle: { color: grid } }, axisLabel: { color: text }, splitLine: { show: false } }, o.xAxis),
        yAxis: merge({ axisLine: { show: false }, axisLabel: { color: text }, splitLine: { lineStyle: { color: grid } } }, o.yAxis),
      },
      true,
    );
  }, [option, dark, theme]);

  return (
    <Box role="img" aria-label={summary} sx={{ position: 'relative' }}>
      <Box ref={ref} aria-hidden sx={{ width: '100%', height }} />
    </Box>
  );
}
