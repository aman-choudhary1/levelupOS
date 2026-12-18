import { alpha, createTheme, type Theme } from '@mui/material/styles';

declare module '@mui/material/styles' {
  interface Palette {
    sidebar: string;
    border: string;
  }
  interface PaletteOptions {
    sidebar?: string;
    border?: string;
  }
}

export type Mode = 'dark' | 'light';

/** Design tokens from docs/UI_DESIGN.md. */
const tokens = {
  dark: {
    bg: '#0B1120',
    paper: '#172033',
    sidebar: '#111827',
    primary: '#6366F1',
    text: '#F8FAFC',
    secondaryText: '#94A3B8',
    border: 'rgba(148, 163, 184, 0.14)',
  },
  light: {
    bg: '#F5F7FB',
    paper: '#FFFFFF',
    sidebar: '#FFFFFF',
    primary: '#4338CA',
    text: '#172033',
    secondaryText: '#475569',
    border: 'rgba(23, 32, 51, 0.10)',
  },
};

export function createAppTheme(mode: Mode): Theme {
  const t = tokens[mode];
  return createTheme({
    palette: {
      mode,
      primary: { main: t.primary, contrastText: '#FFFFFF' },
      secondary: { main: '#14B8A6' },
      success: { main: mode === 'dark' ? '#14B8A6' : '#0F766E' },
      warning: { main: mode === 'dark' ? '#F59E0B' : '#B45309' },
      error: { main: mode === 'dark' ? '#F43F5E' : '#BE123C' },
      info: { main: mode === 'dark' ? '#38BDF8' : '#0369A1' },
      background: { default: t.bg, paper: t.paper },
      text: { primary: t.text, secondary: t.secondaryText },
      divider: t.border,
      sidebar: t.sidebar,
      border: t.border,
    },
    shape: { borderRadius: 12 },
    spacing: 8,
    typography: {
      fontFamily: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      h1: { fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.02em' },
      h2: { fontSize: '1.4rem', fontWeight: 700, letterSpacing: '-0.015em' },
      h3: { fontSize: '1.15rem', fontWeight: 650 },
      h4: { fontSize: '1rem', fontWeight: 650 },
      h5: { fontSize: '0.95rem', fontWeight: 650 },
      h6: { fontSize: '0.875rem', fontWeight: 650 },
      subtitle2: { fontWeight: 600 },
      button: { textTransform: 'none', fontWeight: 600 },
      overline: { fontWeight: 700, letterSpacing: '0.08em' },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: { backgroundColor: t.bg, WebkitFontSmoothing: 'antialiased' },
          '*:focus-visible': { outline: `2px solid ${t.primary}`, outlineOffset: 2 },
          '::selection': { background: alpha(t.primary, 0.35) },
          '@media (prefers-reduced-motion: reduce)': {
            '*, *::before, *::after': { animationDuration: '0.01ms !important', transitionDuration: '0.01ms !important' },
          },
        },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { backgroundImage: 'none', border: `1px solid ${t.border}` } },
      },
      MuiCard: { defaultProps: { elevation: 0 } },
      MuiAppBar: { styleOverrides: { root: { border: 'none' } } },
      MuiDrawer: { styleOverrides: { paper: { border: 'none' } } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: { root: { borderRadius: 10, minHeight: 40 }, sizeSmall: { minHeight: 32 } },
      },
      MuiIconButton: { styleOverrides: { root: { borderRadius: 10 } } },
      MuiChip: { styleOverrides: { root: { fontWeight: 600, borderRadius: 8 } } },
      MuiTooltip: { defaultProps: { arrow: true } },
      MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
      MuiSelect: { defaultProps: { size: 'small' } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 16 } } },
      // Neutral track so an empty bar never looks full; the bar keeps the semantic colour.
      MuiLinearProgress: { styleOverrides: { root: { borderRadius: 99, height: 8, backgroundColor: mode === 'dark' ? 'rgba(148,163,184,0.16)' : 'rgba(23,32,51,0.08)' }, bar: { borderRadius: 99 } } },
      MuiTableCell: { styleOverrides: { root: { borderColor: t.border } } },
      MuiTab: { styleOverrides: { root: { minHeight: 44, textTransform: 'none', fontWeight: 600 } } },
      MuiTabs: { styleOverrides: { root: { minHeight: 44 } } },
      MuiListItemButton: { styleOverrides: { root: { borderRadius: 10 } } },
    },
  });
}
