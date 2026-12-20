import express, { Router } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from './env.js';
import { apiLimiter, errorHandler, notFoundHandler, originGuard, requireAuth, requireCsrf } from './middleware.js';
import { authPublicRoutes, authRoutes } from './modules/auth.js';
import { settingsRoutes } from './modules/settings.js';
import { learningRoutes } from './modules/learning.js';
import { sessionRoutes } from './modules/sessions.js';
import { assessmentRoutes } from './modules/assessments.js';
import { dsaRoutes } from './modules/dsa.js';
import { jobRoutes } from './modules/jobs.js';
import { plannerRoutes } from './modules/planner.js';
import { projectRoutes } from './modules/projects.js';
import { habitRoutes } from './modules/habits.js';
import { noteRoutes } from './modules/notes.js';
import { dashboardRoutes } from './modules/dashboard.js';
import { analyticsRoutes } from './modules/analytics.js';
import { backupRoutes } from './modules/backup.js';
import { aiRoutes } from './modules/ai.js';
import { playlistRoutes } from './modules/playlists.js';
import { productivityRoutes } from './modules/productivity.js';
import { examPlanRoutes } from './modules/examplan.js';
import { englishRoutes } from './modules/english.js';
import { insightsRoutes } from './modules/insights.js';
import { courseRoutes } from './modules/courses.js';

/** Fields stored as date-only columns: serialise as YYYY-MM-DD. */
const DATE_ONLY = new Set([
  'date',
  'dueDate',
  'startDate',
  'targetDate',
  'endDate',
  'appliedDate',
  'followUpDate',
  'offerDeadline',
  'recurrenceDate',
  'weekStart',
]);
const ISO_MIDNIGHT = /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/;

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1);
  app.set('json replacer', (key: string, value: unknown) =>
    DATE_ONLY.has(key) && typeof value === 'string' && ISO_MIDNIGHT.test(value) ? value.slice(0, 10) : value,
  );

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'blob:', 'https://i.ytimg.com'],
          'frame-src': ["'self'",'https://www.youtube-nocookie.com'],
          // Playback of your own speaking-practice recordings (kept in the browser).
          'media-src': ["'self'", 'blob:'],
          'font-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
          'frame-ancestors': ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(express.json({ limit: '25mb' }));
  app.use(cookieParser());

  const api = Router();
  api.use(apiLimiter);
  api.use(originGuard);
  api.get('/health', (_req, res) => res.json({ data: { status: 'ok' } }));
  // Static bridge with opaque origin. No user data or credentials in this response.
  api.get('/python-lab', (_req,res)=>{
    res.set('Content-Security-Policy',"default-src 'none'; sandbox allow-scripts; frame-ancestors 'self'; worker-src blob:; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; connect-src blob:");
    res.set('X-Frame-Options','SAMEORIGIN');
    res.type('html').send(`<!doctype html><title>Isolated Python lab</title><script>
      addEventListener('message',event=>{
        if(event.source!==parent)return;
        const {source,wasm,code,tests}=event.data;
        const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
        const worker=new Worker(url);
        function finish(result){
          clearTimeout(timer);
          worker.terminate();
          URL.revokeObjectURL(url);
          parent.postMessage(result,'*');
        }
        const timer=setTimeout(()=>finish({error:'Time limit reached (6 seconds).'}),6000);
        worker.onmessage=e=>finish(e.data);
        worker.onerror=e=>finish({error:e.message||'Worker failed to start.'});
        worker.postMessage({wasm,code,tests},[wasm]);
      },{once:true});
    </script>`);
  });
  api.use('/auth', authPublicRoutes());

  const secured = Router();
  secured.use(requireAuth, requireCsrf);
  secured.use('/auth', authRoutes());
  secured.use(settingsRoutes());
  secured.use(learningRoutes());
  secured.use(sessionRoutes());
  secured.use(assessmentRoutes());
  secured.use(dsaRoutes());
  secured.use(jobRoutes());
  secured.use(plannerRoutes());
  secured.use(projectRoutes());
  secured.use(habitRoutes());
  secured.use(noteRoutes());
  secured.use(dashboardRoutes());
  secured.use(analyticsRoutes());
  secured.use(backupRoutes());
  secured.use(aiRoutes());
  secured.use(playlistRoutes());
  secured.use(productivityRoutes());
  secured.use(examPlanRoutes());
  secured.use(englishRoutes());
  secured.use(insightsRoutes());
  secured.use(courseRoutes());
  api.use(secured);
  api.use(notFoundHandler);

  app.use('/api/v1', api);

  if (env.SERVE_WEB) {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const webDist = path.resolve(here, '../../web/dist');
    if (fs.existsSync(path.join(webDist, 'index.html'))) {
      app.use(
        express.static(webDist, {
          index: false,
          maxAge: '1h',
          // The service worker and manifest must always be revalidated so app updates arrive.
          setHeaders: (res, file) => {
            if (/(sw\.js|manifest\.webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
          },
        }),
      );
      app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
    } else {
      console.warn('[levelup] SERVE_WEB=true but apps/web/dist is missing. Run `npm run build`.');
    }
  } else if (env.NODE_ENV === 'development') {
    // In dev the UI runs on Vite (APP_ORIGIN). Opening the API port in a browser goes there instead of a bare 404.
    app.get(/^(?!\/api\/|\/\.well-known\/).*/, (req, res) => res.redirect(302, new URL(`/${req.originalUrl.replace(/^[/\\]+/, '')}`, env.APP_ORIGIN).toString()));
  }

  app.use(errorHandler);
  return app;
}
