import { lazy, Suspense, useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { AppShell } from './components/AppShell';
import { LoadingCards } from './components/ui';
import { useMeQuery } from './api/endpoints';
import { api } from './api/base';
import { setThemePref, useAppDispatch } from './store';
import LoginPage from './pages/Login';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Planner = lazy(() => import('./pages/Planner'));
const Focus = lazy(() => import('./pages/Focus'));
const Revisions = lazy(() => import('./pages/Revisions'));
const Exam = lazy(() => import('./pages/Exam'));
const TestAttempt = lazy(() => import('./pages/TestAttempt'));
const TestResults = lazy(() => import('./pages/TestResults'));
const Learn = lazy(() => import('./pages/Learn'));
const RoadmapPage = lazy(() => import('./pages/RoadmapPage'));
const Dsa = lazy(() => import('./pages/Dsa'));
const TrackPage = lazy(() => import('./pages/TrackPage'));
const Jobs = lazy(() => import('./pages/Jobs'));
const Projects = lazy(() => import('./pages/Projects'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'));
const Habits = lazy(() => import('./pages/Habits'));
const Goals = lazy(() => import('./pages/Goals'));
const Journal = lazy(() => import('./pages/Journal'));
const Notes = lazy(() => import('./pages/Notes'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Settings = lazy(() => import('./pages/Settings'));
const Playlists = lazy(() => import('./pages/Playlists'));
const Growth = lazy(() => import('./pages/Growth'));
const Today = lazy(() => import('./pages/Today'));
const TimeAudit = lazy(() => import('./pages/TimeAudit'));
const PlaylistDetail = lazy(() => import('./pages/PlaylistDetail'));
const English = lazy(() => import('./pages/English'));
const Readiness = lazy(() => import('./pages/Readiness'));
const AiCourse = lazy(() => import('./pages/AiCourse'));

/** Where to go after signing in: the ?next= path if it is a local path, else the dashboard. */
function safeNext(search: string) {
  const next = new URLSearchParams(search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/dashboard';
}

function Splash() {
  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }} aria-busy="true" aria-label="Loading LevelUp OS">
      <CircularProgress />
    </Box>
  );
}

export function App() {
  const me = useMeQuery();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  // Session expired while signed in → clear cached private data and go to login.
  // (Only when we *were* authenticated, otherwise resetting would refetch /auth/me in a loop.)
  const wasAuthed = useRef(false);
  wasAuthed.current = Boolean(me.data);
  useEffect(() => {
    const onUnauthorized = () => {
      if (!wasAuthed.current) return;
      wasAuthed.current = false;
      dispatch(api.util.resetApiState());
      if (location.pathname !== '/login') navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    };
    window.addEventListener('levelup:unauthorized', onUnauthorized);
    return () => window.removeEventListener('levelup:unauthorized', onUnauthorized);
  }, [dispatch, navigate, location]);

  // Theme preference follows the saved profile on first load.
  useEffect(() => {
    const t = me.data?.user.theme;
    if (t && !localStorage.getItem('lu.theme')) dispatch(setThemePref(t));
  }, [me.data?.user.theme, dispatch]);

  // Splash only for the very first session check (never while re-checking).
  const settled = useRef(false);
  if (!me.isLoading) settled.current = true;
  if (!settled.current) return <Splash />;
  const authed = Boolean(me.data);

  return (
    <Routes>
      <Route path="/login" element={authed ? <Navigate to={safeNext(location.search)} replace /> : <LoginPage />} />
      <Route path="/exam/attempt/:id" element={authed ? <Suspense fallback={<Splash />}><TestAttempt /></Suspense> : <Navigate to="/login" replace />} />
      <Route
        element={
          authed ? (
            <AppShell>
              <Suspense fallback={<LoadingCards count={4} />}>
                <Routes>
                  <Route path="/growth" element={<Growth />} />
                  <Route path="/today" element={<Today />} />
                  <Route path="/readiness" element={<Readiness />} />
                  <Route path="/time-audit" element={<TimeAudit />} />
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/planner" element={<Planner />} />
                  <Route path="/focus" element={<Focus />} />
                  <Route path="/revisions" element={<Revisions />} />
                  <Route path="/exam" element={<Exam />} />
                  <Route path="/exam/results/:id" element={<TestResults />} />
                  <Route path="/learn" element={<Learn />} />
                  <Route path="/learn/:id" element={<RoadmapPage />} />
                  <Route path="/dsa" element={<Dsa />} />
                  <Route path="/system-design" element={<TrackPage kind="SYSTEM_DESIGN" />} />
                  <Route path="/ai-learning" element={<TrackPage kind="AI" />} />
                  <Route path="/ai-course" element={<AiCourse />} />
                  <Route path="/playlists" element={<Playlists />} />
                  <Route path="/playlists/:id" element={<PlaylistDetail />} />
                  <Route path="/jobs" element={<Jobs />} />
                  <Route path="/english" element={<English />} />
                  <Route path="/projects" element={<Projects />} />
                  <Route path="/projects/:id" element={<ProjectDetail />} />
                  <Route path="/habits" element={<Habits />} />
                  <Route path="/goals" element={<Goals />} />
                  <Route path="/journal" element={<Journal />} />
                  <Route path="/notes" element={<Notes />} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route path="/assistant" element={<Assistant />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </Suspense>
            </AppShell>
          ) : (
            <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
          )
        }
        path="/*"
      />
    </Routes>
  );
}
