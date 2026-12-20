# LevelUp OS — Become Better Every Day

A private, single-owner personal operating system for **CSPDCL Programmer exam preparation**, **DSA / System Design / AI engineering** learning, **job search**, and **daily productivity** — with real data, real analytics and no fake numbers.

> Originally a specification kit (see `docs/`, `prompts/`, `data/`, `sources/`). It is now a working application built from that specification. See `docs/PROGRESS.md` for the phase-by-phase record and test evidence.

## What you get

| Area | Highlights |
|---|---|
| **Dashboard** | Personal greeting, *next best moves* (rule-based from your real plan/revisions/deadlines), KPIs (study today, tasks, revisions, follow-ups, streak, productivity score), exam countdown & today's plan day, priorities, due revisions, learning progress, 7-day chart, 12-month heatmap, deadlines, job pipeline, habits, XP level. Widgets are customisable (Settings → Dashboard). |
| **CSPDCL exam** | A 60-day study workspace with 40 learning days, six checkpoints, four focused revision days and ten full mocks. Daily prompts for a personal ChatGPT tutor use exact technical and general subtopics, study budget, mistakes and due revisions. Review and confirm JSON progress imports, log study time and inspect the syllabus coverage audit. Includes a 50-question diagnostic, evidence-based mastery, rest periods, a mistake notebook and +1 / ?0.25 / 0 scoring. |
| **Learning engine** | Unlimited editable roadmaps → subjects/modules → topics → subtopics, prerequisites, resources, Markdown notes (code + Mermaid), target dates, estimates, understanding rating, study time per topic, spaced repetition (1/3/7/15/30 days with Again/Hard/Good/Easy). |
| **DSA** | **Import your own Excel/CSV DSA sheet** (Pattern · Question · Link 1–3) as your question list — sheet tracker with progress ring, sheet map, pattern sections, one-click done, next-up and re-import that never resets progress. Problem tracker (LeetCode/GFG/… links), difficulty, patterns, status, intuition, brute force, optimal, code with syntax highlighting, complexity, attempt log, automatic reviews, pattern coverage, mistakes, interview routine. |
| **System Design / AI** | Seeded roadmaps, HLD/LLD design-doc templates with Mermaid architecture diagrams, interview framework, experiments & AI projects. |
| **YouTube playlists** | Paste a playlist link → every video imported (title, thumbnail, duration; big playlists paginated). Tick videos off, see % done, videos left and hours remaining, play inside the app, “mark watched & next”, “mark up to here”, Sync for new videos (progress kept). Link to System Design / DSA / AI roadmaps (shown as a tab there). Optional: watched time counts as study time. Optional `YOUTUBE_API_KEY` uses the official API; without it the public playlist page is read. |
| **English & confidence** | Speak interview answers out loud: live transcript, filler/pace analysis, self-rating, STAR/PREP answer bank, timed mock interviews, phrase & correction flashcards, progress charts, optional AI feedback. |
| **Mission control** | Exam and interview readiness scores with the reasons behind them, a rough marks estimate, and a ranked "do this next" list. A top-bar **Now** button, plan-block reminders, spaced **mistake review**, an automatic daily backup and phone/desktop install (PWA). |
| **Jobs** | Kanban (drag & drop + accessible menu) and sortable table, full application details, resume version, salary, recruiter, interview rounds with feedback, follow-ups, offer management, rejection learnings, status history timeline, conversion funnel. Never applies on your behalf. |
| **Today (daily command center)** | **Plan my day**: one click time-blocks the day from your exam plan, due revisions, your tasks, the next playlist videos and one DSA problem; deep work goes into your personal peak-focus hours (learned from focus sessions), light work into low-energy slots, fixed events are respected, the study budget is honoured and anything that does not fit is listed. Preview → untick → apply; **re-plan the rest of the day** any time; **plan tomorrow**. Current-block card with one-click focus. **Shutdown ritual**: review, move leftovers, tomorrow’s top 3, journal. **Distraction log** on the Focus page. **Time audit**: planned vs actually focused, estimate accuracy per category, biggest time-killers and when they strike. |
| **Productivity** | Day/week/month planner, time blocking, recurring tasks (idempotent), natural-language quick add (`Revise OS tomorrow !high #study 45m`), overdue inbox, goals (roadmap/metric/task-based progress), Pomodoro & focus sessions that survive refresh, manual time logs, daily journal, weekly review pre-filled with real stats. |
| **Habits** | Custom schedules, rest days that never break streaks, current/best streaks, 30-day consistency, templates (gym, reading, coding, learning…). |
| **Projects** | Milestones (drive completion %), feature backlog & task board, notes, GitHub/deploy links. |
| **Knowledge base** | Notes, code snippets, bookmarks, tags, categories, `[[wiki links]]` with backlinks, links to topics/projects, global search + command palette (Ctrl/⌘+K). |
| **Analytics** | Daily/weekly/monthly study time, distribution by roadmap, weekday pattern, completions, subject progress, exam trend & topic accuracy, DSA by difficulty, job funnel, habit consistency, productivity score series, goals, personalised insights. |
| **AI assistant (optional)** | Study plan, quiz drafts, explanations, interview practice, weakness analysis, weekly summary, task prioritisation. Disabled without a key; shows the exact data preview before sending; drafts only. |
| **Settings & data** | Profile, theme (dark/light/system), timezone, exam date, targets, score weights, notifications (+ optional browser notifications), JSON backup/restore with preview, CSV exports, re-import starter content, password change, session management. |

Extras: keyboard shortcuts (`n` new task, `g d/p/f/r/e/l/a/s/i/j/o/h/w/n/y`, `?` help), notification centre, XP/levels computed only from real activity, exam pace tracker, original starter question bank (148 items, **DRAFT** until you review them — never labelled as PYQs).

## Daily CSPDCL study

1. Open **Exam ? Study workspace**. Start with the 50-question diagnostic in the portal or generate its ChatGPT prompt. You can also fill the generated diagnostic JSON manually using results you recorded.
2. Select a day and prompt type, then choose **Start Learning**, **Copy Full Tutor Prompt**, and **Open ChatGPT**. Paste the prompt into ChatGPT. The workflow uses manual copy and paste and requires no AI API key.
3. Paste the returned JSON under **Import Tutor Report**, preview the updates, then confirm. Successful reports advance the exact subtopics, save notes and mistakes, and schedule revisions when a parent topic is completed. Use the built-in timer to record study time.
4. Use **Syllabus coverage audit** to inspect each assignment and estimated workload conflict. **60-day plan** supports moving missed work into checkpoints, shifting remaining days, or adding rest periods. A pending day can also be moved from its schedule history panel.

Portal mastery requires at least eight actual graded answers and successful practice in at least two distinct portal assessments, with an 85% default accuracy threshold. Imported ChatGPT practice is tracked separately. Portal full mocks require 80 technical and 20 general reviewed questions. ChatGPT mock prompts are available as AI-generated practice material. Review timing and results from those sessions before using them to guide preparation.

## Tech stack
React 19 · TypeScript · Vite · MUI 7 · Redux Toolkit + RTK Query · React Router 7 · ECharts 6 · Framer Motion · Node 22 · Express 5 · Prisma 6 · PostgreSQL 16 · Zod · Argon2id · Vitest · Supertest · Playwright · Docker Compose. Modular monolith with npm workspaces:

```
apps/api        Express API (modules/, services/, scripts/, prisma/, test/)
apps/web        React app (pages/, components/, api/, lib/)
packages/shared Zod schemas + pure business logic (scoring, revisions, streaks, recurrence, score, XP, dates)
data/           Seed JSON (roadmaps, 60-day plan, problems, resources, checklists, starter question bank)
e2e/            Playwright browser tests (desktop + mobile)
docs/           Specs, PROGRESS, DEPLOYMENT, TROUBLESHOOTING
scripts/        backup.mjs / restore.mjs (pg_dump / pg_restore via Docker)
```

## Run locally on Windows (Docker Desktop)

Prerequisites: Node.js 22 LTS, Docker Desktop, Git.

```powershell
# 1. Configure
copy .env.example .env        # then edit: set POSTGRES_PASSWORD, SESSION_SECRET (and the same password inside DATABASE_URL / TEST_DATABASE_URL)
# generate a secret:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# 2. Install and start PostgreSQL (localhost:5434 only)
npm install
npm run db:up
npm run db:migrate

# 3. Create YOUR owner account (prompts for a password; also imports starter content)
npm run owner:create -- --email you@example.com --name Aman

# 4. Develop (API on :4100, web on :5180 with proxy)
npm run dev
# open http://localhost:5180
```

**Personal mode (no login screen):** set `AUTO_LOGIN=true` in `.env`. The app then opens straight into your workspace, creating the owner and starter content on first visit. It only works for requests from this computer, and is refused behind a proxy. Keep it `false` on any server others can reach.

Ports 4100/5180/5434 were chosen to avoid common conflicts; change `PORT`, `WEB_PORT`, `POSTGRES_PORT` and `APP_ORIGIN` in `.env` if needed.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Shared lib watch + API (tsx watch) + Vite |
| `npm run build` / `npm start` | Production build / start API (set `SERVE_WEB=true` to serve the built UI on one origin) |
| `npm run typecheck` · `npm run lint` | Strict TypeScript across workspaces · ESLint |
| `npm run test:unit` | Shared logic + web unit tests (Vitest) |
| `npm run test:api` | Prepares the **isolated test DB** (`TEST_DATABASE_URL`) and runs Supertest integration tests |
| `npm run test:e2e` | Playwright desktop + mobile against the production build (needs `npm run build` and `npx playwright install chromium`) |
| `npm run db:migrate` / `db:migrate:dev` | Apply migrations / create a new migration in development |
| `npm run db:seed` | Idempotent starter content import (never resets progress) |
| `npm run owner:create -- --email … [--reset-password]` | Create the single owner / reset password (revokes sessions) |
| `npm run backup` / `npm run restore -- backups/<file>.dump --yes` | Full PostgreSQL dump / restore via Docker |

## Production with Docker
See `docs/DEPLOYMENT.md`. In short: `docker compose --profile app up -d --build`, then `docker compose exec app node apps/api/dist/scripts/create-owner.js --email you@example.com`. Put it behind HTTPS (set `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `APP_ORIGIN_PROD=https://your.domain`). Nothing is deployed automatically.

## Privacy & security
Single owner, no public registration · Argon2id passwords · random session tokens stored HMAC-hashed · HttpOnly + SameSite=Strict cookies · CSRF token + Origin checks on every mutation · Helmet CSP · rate-limited login and AI · Zod validation everywhere · owner-scoped queries (404 for other owners' IDs) · sanitized Markdown · no secrets in logs or exports. Exports and backups contain personal data — keep them private. `.env`, `backups/` and `.npmrc` are git-ignored.

## Defaults & caveats
New exam plans start on the owner?s local date by default. Configure the start date, rest periods, study budget and target exam date in Exam ? 60-day plan ? Plan settings. The recruitment notice verifies the CBT and interview rules. The master syllabus and its recommended additions form the working preparation curriculum. The supplied notice gives no detailed official syllabus, subject-wise weightage or exam date.

## Growth lab and daily planning

Open **Career → Growth lab** after signing in. No database migration or AI subscription is required for the core workflow.

1. In **Direction**, enter one learning goal, the role you want and comma-separated skills. Choose Job switch for career preparation, Interview for mock practice, Explore for independent learning, Exam for CSPDCL, or Balanced. Save your direction.
2. In **Job match**, select a saved application or paste a listing. Compare keywords with your skills, click a gap and choose a practice exercise. Review matches manually. Add a resume task or open a project story.
3. In **Practice**, try recall, explanation, solving, application or one of five mock rounds. For a saved note, write your answer before revealing the original. Grade the attempt to schedule another review. Attempts are notes in the Growth lab category. Independent practice on distinct days expands the interval to 3, 7, 14 and 30 days. Hints and retries reset it to one day. Growth lab shows its own queue and sends the earliest due topic to the planner.
4. In **Today**, set available minutes and one outcome. Minimum caps the day at 25 minutes. Rest skips new suggestions and preserves existing commitments. Preview before applying. Fixed blocks and completed generated work consume capacity. Oversized items stay in the tray. Manually moving tasks outside the planner can exceed the limit.
5. In **Focus**, use Quiet mode and enter the outcome and next step before finishing. These are saved with the finished session. Use **Weekly review** to compare focus days, outcomes, recall and applications.
6. In **Portfolio**, save an interview story linked to a project. Mission control accounts for documented projects and latest unassisted DSA solves.

Optional AI actions open an editable Assistant draft, limited to 4,000 characters. Review the preview before confirming. A configured provider may charge for use. No applications are sent. Save answers and project notes before leaving the page. The app uses the existing notes list limit of 500 for the Growth lab view. Keep practice tags, titles and categories intact for accurate history.

## AI from Scratch for full-stack developers

Open **Learn → AI from Scratch** at /ai-course. Add the course once. New installs start with **Deep Mastery**. Choose it on an existing installation to keep your progress. The first ML lesson leads into maths, then the rest of the technical course including all 85 capstones. **Everything** adds 13 setup lessons to the 529 in Deep Mastery. The original Job path remains available. Use the phase, practice, type and duration filters together. Lesson URLs preserve your search and sort order.

**Deep dive** includes a Hinglish phase guide, a worked example, design practice and assignment notes. The ML workshop includes a synthetic CSV. The source chapters remain in English. Submit a recall answer and self-rate it to schedule a retry tomorrow or a review in 3, 7, 14 or 30 days. The last rating per local day counts. **Review** prioritizes due material, failed recall and latest lesson quizzes under 80%. Its weekly check uses up to five lessons with rotating questions. Results are saved separately in Knowledge.

**Job Ready** starts with a 45-minute ticket triage lesson. It contains 100 lessons in ten stages, including nine capstones. The source estimates add up to about 300 hours. Each stage includes a build brief, a Hindi explanation in Roman script, an interview prompt and a tested Python exercise. The final project is an adaptive personal tutor.

- Use **Read** for the lesson, **Visual lab** to explore five models and **Python** for small exercises. MicroPython runs in a disposable browser worker inside a sandboxed frame. Heavy libraries and external files need your own development environment. Run tests and save the solution to receive stage credit.
- **Quiz** covers 392 of 542 lessons with 2,362 source questions. The latest score, a written explanation and a stage lab are practice indicators, separate from completion. Results are personal study records, not certified assessments. Review saved attempts in History. Save drafts before leaving. Mentor opens a preview in the existing optional AI assistant.
- **Projects** lists all 85 capstones. Creating a project links a five-milestone plan to the lesson. Track delivery in Projects and write the story in Growth lab. Spaced revision is opt-in. Today includes the next guided lesson when capacity permits outside Exam and Interview modes.

The local Markdown and quiz snapshot in data/ai-reader.json is from [AI Engineering from Scratch](https://github.com/rohitg00/ai-engineering-from-scratch/tree/97b75a53d682495a523a3512871be0c4fb8b2c4b), copyright 2026 Rohit Ghumare. The MIT notice accompanies the data and is visible in the reader. Original figures and external resources are links. To reproduce this snapshot from the pinned public archive, run node scripts/course-source.cjs from the root after installing development dependencies. Run the unit tests to validate the mapping. Restart the API after a refresh.

## Telegram bot (optional)

A personal bot inside the API process. It long-polls Telegram, so no port is opened and no webhook is needed. It works only while the API runs on your PC. Messages sent while the PC is off are handled when it starts.

1. In Telegram, open @BotFather, send /newbot and copy the token into `.env` as `TELEGRAM_BOT_TOKEN`.
2. Restart the app and send /start to your bot. It replies with your numeric id. Put it in `.env` as `TELEGRAM_USER_ID` and restart again.

Until `TELEGRAM_USER_ID` is set, the bot only replies with the sender's id. Afterwards it answers that one user in a private chat and ignores everyone else.

| Command | What it does |
|---|---|
| /today | Open tasks, due revisions and mistakes, interviews (time only) and the next AI lesson, with done buttons |
| /plan | Previews the rest of today from the day planner. Nothing is saved until you tap Apply |
| /add | Adds a task: `/add kal shaam 7 baje DBMS revise 45m !high #study`. Understands aaj, kal, parso, weekdays, `6:30pm`, `19:30` and the usual quick-add tags. No date means today |
| /note | Saves a note tagged `telegram` |
| /quiz | One MCQ from your question bank, optionally filtered by subject or topic (`/quiz dbms`). Due mistakes come first. Wrong answers go to Mistakes and correct answers count as a due mistake review. Drafts are labelled. Answers are not test attempts |
| /habits | Tick today's scheduled habits |
| /review | Day summary, habits, mood, then a reply with tomorrow's top 3 (saved as tasks and in the journal) |

Automatic messages: the morning plan at your day start time (up to five hours late if the PC starts late), a reminder with Done and Snooze buttons when a time-blocked task starts (off when task notifications are off in Settings), one hour before an interview, and the check-in at your shutdown time unless the shutdown ritual is already done. Each is sent once, even across restarts.

Telegram's servers carry these messages. Company names, recruiter details and saved notes are never sent. Your own task titles and questions are. AI chat is not part of the bot.
