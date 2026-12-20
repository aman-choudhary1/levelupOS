# Troubleshooting

| Symptom | Fix |
|---|---|
| `Invalid environment configuration` on start | The message lists which variables are wrong. Compare `.env` with `.env.example`; `SESSION_SECRET` needs ≥ 32 characters; `APP_ORIGIN` must be a full URL such as `http://localhost:5180`. |
| `Can't reach database server at localhost:5434` | `npm run db:up`, wait for the container to be healthy, check `POSTGRES_PORT` and that the password in `DATABASE_URL` equals `POSTGRES_PASSWORD`. |
| Port already in use (4100 / 5180 / 5434) | Change `PORT`, `WEB_PORT` (+ `APP_ORIGIN`) or `POSTGRES_PORT` (+ the port inside both database URLs) in `.env`. |
| Login page says *No owner account exists* | `npm run owner:create -- --email you@example.com`. Only one owner is allowed; use `--reset-password` to change it. |
| `Too many requests` at login | The login limiter (10 failed attempts / 15 min per IP) — wait or raise `LOGIN_RATE_LIMIT`. |
| `Security token missing or invalid` (403) | The CSRF cookie is missing/stale. Refresh the page or sign in again. Make sure you open the app on exactly `APP_ORIGIN`. |
| `Cross-site request blocked` | You are calling the API from a different origin than `APP_ORIGIN`. Use the Vite URL in dev or the same origin in production. |
| Full mock says *Not enough eligible questions* | Full mocks use only **reviewed** questions: 80 technical + 20 general. Review the starter drafts in Exam → Question bank (select → *Mark reviewed*) or import more. Nothing is ever padded with fake questions. |
| Exam/roadmaps are empty | Run `npm run db:seed` or Settings → Data → *Re-import starter content*. Re-importing never resets progress. |
| Times/streaks look a day off | Set your timezone in Settings → Profile; all local dates use it. Sessions count toward the local date on which they **started**. |
| `npm install` fails with `ENOSPC` on Windows | The drive holding the npm cache is full. Point the cache at another drive with a project `.npmrc` containing `cache=D:\path\npm-cache`, and set `TEMP`/`TMP` to a folder on that drive for the install. |
| Playwright: *Executable doesn't exist* | `npx playwright install chromium` (set `PLAYWRIGHT_BROWSERS_PATH` to a drive with space if needed, and use the same value when running `npm run test:e2e`). |
| `docker compose` / `docker ps` hang | Docker Desktop's engine is unresponsive (common after the system drive filled up). Free disk space, then restart Docker Desktop (tray icon → Restart). Your data lives in the `levelup_pgdata` volume. |
| Tests touch my real data? | No. API and E2E tests only use `TEST_DATABASE_URL` and refuse to run if it equals `DATABASE_URL`. |
| AI assistant: *not configured* | Expected without a key. Set `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` and restart. The app never simulates AI output. |
| Mermaid diagram error | The diagram text is invalid; the message shows the parser error. Code blocks must start with ```` ```mermaid ````. |
| Telegram bot does not answer | Check the API log. "rejected TELEGRAM_BOT_TOKEN": copy the token again from @BotFather. "send it /start": set `TELEGRAM_USER_ID` to the id it replied with and restart. Only one running copy of the app can poll a bot. |
| No Telegram reminders | The app must be running. Reminders use your day start, shutdown time and task notifications from Settings, and the timezone in Settings → Profile. |
