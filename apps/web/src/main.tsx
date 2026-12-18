import { StrictMode, useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { CssBaseline, ThemeProvider, useMediaQuery } from '@mui/material';
import '@fontsource-variable/inter';
import { store, useAppSelector } from './store';
import { createAppTheme } from './theme';
import { App } from './App';
import { ConfirmProvider, ErrorBoundary, ToastProvider } from './components/ui';

function Themed() {
  const pref = useAppSelector((s) => s.ui.themePref);
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const mode = pref === 'system' ? (prefersDark ? 'dark' : 'light') : pref;
  const theme = useMemo(() => createAppTheme(mode), [mode]);
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.palette.background.default);
  }, [theme]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ErrorBoundary>
        <ToastProvider>
          <ConfirmProvider>
            <App />
          </ConfirmProvider>
        </ToastProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <Themed />
      </BrowserRouter>
    </Provider>
  </StrictMode>,
);

// Installable app (PWA): the service worker only runs in production builds so dev hot-reload stays untouched.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
