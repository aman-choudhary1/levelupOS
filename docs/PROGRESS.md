# Implementation status

All nine phases are implemented. The owner explicitly asked for all phases to run in one go, without stopping at each phase gate (overriding the per-phase stop in `prompts/` and `AGENTS.md`). Each gate below was still checked against `docs/ROADMAP.md`.

| Phase | Status | Evidence |
|---|---|---|
| 1. Foundation & UI | Done | Workspaces, Compose Postgres, migration `20261207083854_init`, Argon2id login, hashed sessions, CSRF + Origin guard, protected shell, themes. Tests: `auth.test.ts` (10), E2E login/logout/mobile shell |
| 2. Universal Learning Engine | Done | Roadmap/subject/topic/subtopic CRUD, prerequisites, resources, notes, study sessions, revisions 1/3/7/15/30, exam seed + 60-day plan, rebase. Tests: `learning.test.ts` (seed twice = no duplicates and progress preserved, malformed seed rejected, rebase, revision transaction), sessions (timer recovery, finish twice) |
| 3. CSPDCL Exam Module | Done | Question bank, import preview, bulk review, tests, 80/20 full mock, deadline, scoring, results, mistakes, weak topics, checklists. Tests: `exam.test.ts` (88/7/5 = 86.25, −25, 0, idempotent submit, deadline, answer-key isolation, insufficient bank, immutable snapshot), E2E full mock |
| 4. Career Learning | Done | DSA/SD/AI seeded, DSA tracker with attempts/code/complexity/reviews, design-doc templates, interview checklists. E2E DSA solve |
| 5. Job Tracker | Done | CRUD, Kanban + table, status history, interviews, follow-ups on dashboard, offers. Tests: jobs history and follow-up, E2E stage move |
| 6. Personal Productivity | Done | Tasks, recurring (idempotent), goals, planner day/week/month + time blocks, habits/rest days, projects, journal, notes, search, focus UI. Tests: recurrence idempotency, habit rest streaks, milestones, backlinks |
| 7. Analytics | Done | Date-filtered series, heatmap, distributions, exam trend, funnel, habits, weighted score with renormalisation, insights. Tests: IST midnight fixture, score fixture, empty state |
| 8. Optional AI | Done | Disabled by default; preview before send; daily cap, rate limit, timeout, token cap; drafts only. Test: works without key, 503 without fake output |
| 9. Production & Backup | Done* | Versioned JSON export/import with preview + transactional restore, CSV exports, Dockerfile + compose `app` profile, pg_dump scripts, docs. Tests: round-trip restore, rollback on bad row, secret-free export, E2E regression. *See limitations |

## Final verification (2026-12-07)
Commands: `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run test:api`, `npm run build`, `npm run test:e2e`.
- Shared unit tests: 27 passed · web unit tests: 4 passed
- API integration (Supertest, isolated `levelup_test` DB): 36 passed (4 files)
- Playwright: 14 passed (13 desktop @1440×900 + 1 mobile Pixel 7)
- Typecheck: 0 errors · ESLint: 0 problems · production build OK
- API latency (local): dashboard ~70 ms, 365-day analytics ~60 ms

Bugs found and fixed during verification: attempt start/deadline clock skew; `/jobs` sort crash on non-null columns; `z.coerce.boolean("false") === true` in query params; TaskDialog form reset on parent re-render; 401 → cache reset → refetch loop on the login page; misleading saturated progress-bar tracks; mobile stat-card label wrapping.

## Addition: YouTube playlist tracker (2026-12-07)
Migration `youtube_playlists` (Playlist, PlaylistVideo). API `/playlists` (import, sync, mark, per-video watched with optional study-time logging), dashboard widget + next-best-action, Playlists page, detail page with embedded youtube-nocookie player, tabs on System Design / AI / DSA. Verified against real public playlists (26, 144 and 315 videos with pagination) and in a real browser. Tests: `playlists.test.ts` (5, YouTube mocked). API suite now 42/42.

## Addition: daily productivity (2026-12-08)
Migration `daily_productivity` (additive: Task.autoPlanDate/autoKind, DayPlan, Distraction; DB backed up first to D:levelup-dataackups). Pure planner `packages/shared/src/dayplan.ts` (energy-aware greedy scheduler, splitting, breaks, overflow) + `services/dayplan.ts` (sources, deep-work budget). API: `/day-plan/*`, `/shutdown`, `/distractions`, `/time-audit`; dashboard next actions “Plan your day” / “Shut down your day”. UI: Today page, plan dialog, shutdown dialog, distraction chips on Focus, Time audit page, planner settings. Tests: shared 6 new, API `productivity.test.ts` 7, E2E `productivity.spec.ts` 1.

## Redesign: CSPDCL 60-day plan v2 (2026-12-08)
Problem found: v1 seed distributed topics by array index (e.g. subject 05 split into halves for “Digital Logic”/“Computer Architecture”), 18 general topics were never linked, there were no checkpoint days and the diagnostic was not scheduled.
Fix: explicit, manually reviewed day → topic mapping by stable seed keys (`data/exam-roadmap.json` v2), per-topic metadata (`data/exam-topic-meta.json`), every starter question tagged to its topic. Manual review caught and fixed two ordering issues (number systems before subnetting; graphs before disjoint sets). Real database upgraded after a pg_dump backup (`D:\levelup-data\backups\before-plan-v2-20261208-1530.dump`): 40/6/14 days, 87 technical topics each once, 40 general slots, 105 revision links, playlists/sessions/revisions/habits/dates unchanged.
Tests: shared 49, API 60 (incl. 11 new), E2E exam-plan spec.
Limitations: 31 of 105 topics have no starter questions — their mastery stays “Practice pending” until you add/import MCQs. Full mocks still require 80+20 REVIEWED questions (starter bank is DRAFT by design).

## Known limitations / follow-ups
- Planner preview/apply re-plans from current data; generated blocks you have not started are replaced on every apply (your own tasks are only re-timed). Energy curve becomes personal after 8 focus sessions of 5+ minutes in the last 30 days.
- Playlist import without `YOUTUBE_API_KEY` reads YouTube’s public page format, which YouTube can change; if imports break, add a free YouTube Data API key to `.env`. Private playlists cannot be imported.
- **Docker image build and `npm run backup` / `restore` were written but not executed.** The Docker Desktop engine became unresponsive during the session (after the system drive ran out of space). The database container kept serving, so every DB test ran. Restart Docker Desktop, then run `docker compose --profile app up -d --build` and `npm run backup`.
- `npm audit --omit=dev`: remaining items are Prisma CLI internals (dev/migration-time only; fix needs a Prisma 7 migration) and Zod 3 memory exhaustion on oversized collections (mitigated by the 25 MB body limit and `.max()` caps on every array; Zod 4 migration left for later). ECharts, Mermaid and react-syntax-highlighter were upgraded to patched majors.
- Reminders are calculated on request (in-app + optional browser notifications while the app is open). There are no e-mail or push notifications.
- Study minutes are attributed to the local date on which a session started.
- Starter question bank (148 original items) imports as DRAFT. Review it before full mocks. It is not a PYQ set.
- The exam date is not in the supplied notice. Set it in Settings when announced.
- Personal mode `AUTO_LOGIN=true` (enabled in this machine's `.env`): no login screen; loopback-only; disabled behind proxies. Covered by an API test (disabled by default) and verified in a real browser. Otherwise the owner account is not created for you (it needs your password): `npm run owner:create -- --email …`.

## CSPDCL study workspace and personal tutor (2026-12-08)

- Reconciled the 12-page master checklist with the original syllabus, recruitment notice and existing seed. `data/exam-curriculum.json`, `data/exam-roadmap.json` and `data/exam-syllabus.json` define the working curriculum. The local audit returned 392 mapped units, zero missing mappings, 60 scheduled days and ten full mocks. At the configured 210 minutes, seven baseline days show extra time estimates.
- Added `packages/shared/src/exam-tutor.ts`, the `exam-tutor` API service and the CSPDCL **Study workspace**. Prompt variants use scheduled scope, existing progress, mistakes and due reviews. Imports preview progress before confirmation, then save practice evidence, notes and mistakes. Completed topics enter the review queue. Portal mastery uses independently graded portal answers and repeated successful assessments. The initial mastery threshold is 85%.
- Updated the existing exam planner, results, ownership checks and backup scope. Added `20261208120000_exam_tutor` and `20261208121000_exam_schedule_history` as additive migrations. Local `npm run db:migrate` and `npm run db:seed` succeeded. The seed created zero duplicate rows, and the authenticated workspace and audit returned successfully from the running portal.
- `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run test:api`, and `npm run build` passed. The isolated API suite passed 65 tests, and the unit suites passed 55. The build reported Vite's large-chunk warning for the existing diagram dependency.
- `npm run test:e2e -- e2e/exam-plan.spec.ts e2e/mobile.spec.ts` passed all three checks, including exact full-prompt copying, confirmed import, plan settings, diagnostic and mobile layout. The Windows runner used installed Chrome via `E2E_CHROMIUM_EXECUTABLE`.
- Scope and next phase. The plan uses the working preparation syllabus and an aspirational 85+ CBT target. ChatGPT sessions use manual copy and paste. To add more native mock variety and graded mastery evidence, review the starter drafts and add reviewed questions where the bank has gaps. Keep the exam date unset until it is confirmed.

## Agent handoff log
- 2026-12-07 · Phases 1–9 · Files: `apps/api/**`, `apps/web/**`, `packages/shared/**`, `e2e/**`, `data/checklists.json`, `data/question-bank-starter.json`, `docker-compose.yml`, `Dockerfile`, `scripts/*`, docs. Migration: `init` (+ partial unique index for one open focus session, revision target check). Next steps: restart Docker and verify the image and backup scripts, create the owner, review starter questions, set the exam date.

## Addition: DSA sheet import & tracker (2026-12-14)
Upload the Excel sheet you follow (Pattern/Status · Question · Link 1–3; “N. Pattern: X” rows are sections; “(easy/medium/hard)” sets difficulty; “Done” = solved) as .xlsx, .csv or pasted rows. Preview shows new/updated/archived counts before anything is written; by default only the sheet's questions stay active (others archived, reversible). New **My sheet** tab: progress ring, difficulty bars, solved this week, reviews due, “next up” with timer, sheet map (one square per question), collapsible pattern sections with one-click done, link chips, filters. Re-import is idempotent and never resets progress.
Backup before migration: `D:\levelup-data\backups\before-dsa-sheet-20261214.dump`.
Tests: shared `dsa-sheet.test.ts` (7), API `dsasheet.test.ts` (4), E2E `dsa-sheet.spec.ts` (real .xlsx upload incl. hyperlink cells).
Limitation: old binary `.xls` is not read — save it as `.xlsx` first.

## Addition: English & confidence for interviews (2026-12-15)
New page **/english** (nav: Career → English & confidence, shortcut `g g`): Practice (prompt of the day, framework hint, peek at prepared answer, record with mic, optional live transcript in Chrome/Edge, filler highlighting, pace/fillers/hedging metrics, coaching tips, 4-part self-rating, playback/download, save, optional AI feedback with preview), Mock interview (3–10 questions, thinking countdown, auto-start mic, answer limit, summary with recordings), Answer bank (37 starter questions across intro/HR/STAR/projects/technical/PSU/situational, STAR/PREP/PPF templates, ready tracking, custom questions), Phrases (36 phrases, words and common Indian-English corrections as spaced flashcards, add your own) and Progress (score & confidence trend, pace & fillers, 30-day minutes, readiness by category, history). Today's plan adds a 15-minute speaking item until you practise that day.
Privacy: audio stays in the browser tab. Live transcript uses the browser's speech service (Chrome sends audio to Google) and can be switched off. Practice material is written for the app — not reported interview questions.
Backup before migration: `D:\levelup-data\backups\before-english-20261215.dump`.
Tests: shared `english.test.ts` (5), API `english.test.ts` (5), E2E `english.spec.ts` (2, fake microphone). Full: unit 61 + 6, API 74, E2E english/dsa-sheet/mobile pass.
Limitations: speech-to-text needs Chrome/Edge and internet; Firefox/Safari can record and type. Grammar correction requires the optional AI setup.

## Addition: Super-app batch 1 (2026-12-15)
- **Mission control** (`/readiness`, nav Today → Mission control, shortcut `g m`): CSPDCL exam readiness and interview readiness scores with transparent weighted parts, a rough marks estimate (own practice trend, clearly labelled not official), days to exam, plan days behind, weakest subjects, upcoming interviews and a ranked "Do this next" list.
- **Now button** (top bar): the running/next block of today's plan with one-click "Start focus", or the best next action when nothing is planned.
- **Plan-block reminders**: in-app toast when a planned block starts; desktop notification too if browser notifications are on.
- **Mistake review** (Revisions → Mistakes): flash-card review of past mistakes on a 1·3·7·15·30-day ladder (Space reveals, 1/2/3 grade); passing the last step marks it fixed.
- **Automatic daily backup**: compressed JSON per day, newest 30 kept, status/back-up-now/download in Settings → Data & backup.
- **Installable app (PWA)**: manifest, icons and a service worker (production builds only; `/api` is never cached).
- Tests: shared 65, web 6, API 78 passing; E2E 23 passing (new `e2e/mission.spec.ts`; two stale assertions updated for the DSA "My sheet" default tab and plan-v2 block titles). Lint and typecheck clean.

## Addition: AI Engineering from Scratch lessons (2026-12-15)
- Reviewed https://aiengineeringfromscratch.com/ (free, MIT-licensed, 20 phases / 542 lessons, code-first, updated 2026-12-14). Added it as an AI resource and linked 2–3 lessons to each of the 32 AI-roadmap topics (`data/career-topic-resources.json`, 82 links, every URL checked to return 200; seeded once by stable key, never overwritten). Existing users received the links via a one-off additive insert (backup `before-aiefs-20261215.dump`). API test added in `learning.test.ts`.

## Addition: AI from Scratch section (2026-12-15)
- New page **/ai-course** (nav: Learn → AI from Scratch, shortcut `g c`): the full *AI Engineering from Scratch* course (20 phases, 542 lessons, list from the course site checked 2026-12-15, `data/ai-from-scratch.json`). "Add course" installs it as a CUSTOM roadmap (seed key `aiefs`, one subject per phase, one topic per lesson; idempotent and additive).
- Continue card (next lesson in path: open, start focus + open, mark done), job-path vs everything toggle (job path = 10 phases, 254 lessons, ~325 h by course estimates), phase grid with progress, lesson list with checkboxes, kind/time, notes (topic drawer), search across all lessons, hide done, stats (done, hours left, this week, finish date after 5 lessons in 14 days).
- Finishing a lesson does not create spaced revisions unless "Spaced revisions for finished lessons" is turned on (roadmap `meta.autoRevisions`). Mission control lists the next course lesson as an action.
- API: `GET /courses/ai-from-scratch`, `POST /courses/ai-from-scratch/install`, `PATCH /courses/ai-from-scratch/settings`. Lesson status uses `PATCH /topics/:id`.
- Installed for the existing owner (backup `before-aicourse-20261215.dump`). Tests: API 80, shared 65, web 6, E2E 24 passing; typecheck and lint clean.

## Growth lab, 2026-12-19

- Shared logic in packages/shared/src/{growth,index,schemas,readiness}.ts adds optional profile validation, mode-aware planning, keyword comparison, spaced practice and evidence-aware readiness. Added packages/shared/test/growth.test.ts.
- apps/api/src/services/{dayplan,readiness,ai}.ts and modules/productivity.ts connect notes, projects, interviews, tasks and goals to planning, enforce the applied limit and adjust coaching. Updated apps/api/test/productivity.test.ts for strict budgeting and a date-scoped check-in.
- apps/web/src/App.tsx, api/types.ts, components/{CheckIn,nav,productivity}.tsx and pages/{Today,Growth,Focus,Assistant}.tsx connect the daily check-in, job match, practice, project stories, weekly report and optional AI previews. README.md has usage instructions. Added e2e/growth.spec.ts.
- Verification used npm run lint, npm run typecheck, npm run test:unit (76 passed) and npm run build (passed with a large ELK bundle warning). The sandboxed test:api attempt could not start tsx and the configured database was offline. Used temporary isolated PostgreSQL with npm run db:test:prepare and Vitest for productivity and insights (12 passed). Updated the test that previously assumed the entire playlist must fit regardless of the total limit.
- No new schema migration. Personal data was not loaded. AI provider calls were not tested. Local skill matches and self-reported outcomes are estimates. The check-in is date scoped and only the most recent check-in is stored. Skill recall uses Growth lab note metadata. The current list is limited to 500 notes. Future work could add a dedicated long-term practice history, configurable percentage allocations and live adaptive voice interviews.
- Playwright test e2e/growth.spec.ts passed both workflows in Chrome, including the 360px check-in. It exposed a quiet-mode stacking issue that blocked selecting an outcome. Fixed the stacking order and repeated the web build and both browser tests successfully. Temporary PostgreSQL instances were stopped. Full API and browser regression suites remain unverified.

## Full-stack developer AI course · 2026-12-19

- Added packages/shared/src/ai-path.ts and its export in index.ts. Ten stages, 100 ordered lessons starting in ML and ending with a personal AI tutor, ten local Python challenges, nine selected source capstones and stage project briefs. Legacy Job and Everything selections remain available.
- scripts/course-source.cjs imports the pinned MIT course into data/ai-reader.json, including 542 Markdown lessons and 2,362 questions for 392 lessons. README.md documents usage and attribution.
- apps/api/src/app.ts, modules/courses.ts and services/{course,readiness,dayplan}.ts support isolated browser Python, owner-checked readings, linked five-milestone projects, practice evidence, path-specific progress and aligned recommendations. Existing settings, topics, notes and project records are reused. No table migration.
- apps/web/src/pages/{AiCourse,Today}.tsx, components/{AiReader,AiExperiments,AiTrack}.tsx, api/{endpoints,types}.ts, lib/pythonLab.ts and the web dependency and lockfile connect the reader, labs, projects, saved work and optional mentor. The app uses a pinned MicroPython wrapper adapted to a classic worker for sandboxed Chrome.
- npm run typecheck, npm run lint, npm run build and npm run test:unit passed (77 tests). Vite warned about the large ELK chunk. Isolated PostgreSQL Vitest course, productivity and insights passed (13 tests). Chrome Playwright e2e/ai-course.spec.ts passed both workflows after fixing worker startup and refining the save toast selector. All ten lab solutions passed their checks under MicroPython. Added packages/shared/test/ai-path.test.ts, extended apps/api/test/course.test.ts and e2e/ai-course.spec.ts.
- Restarted the local API and selected the Full-stack AI path in the existing workspace. Verified selection after refresh, with no completion resets. No external AI calls. Remaining limits include external figures, basic Python runtime, self-assessed written explanations, browser checks in Chrome only and no source quizzes in 150 lessons. Future work could add more per-lesson exercises and richer assessment rubrics.

## 2026-12-19 · Deep Mastery and course navigation

- Added shared ordering for 529 lessons starting with ML then maths. Preserved Job Ready, Job path and Everything. The day planner and readiness suggestions use the chosen path. The existing local installation now uses Deep Mastery, verified after reload.
- Redesigned AiCourse with next lesson, focus, progress comparisons, combined URL filters and collapsible phases. AiTrack supports project picks, linked and unfinished filters. Rapid typing initially dropped characters during router transitions. The browser now owns text entry while search parameters retain filters. Confirmed in local Chrome with “machine learning” and “Personal AI Tutor”.
- Added DeepDive, deepStudy and Weekly. Assignments, recall and weekly quiz reports use existing private Knowledge notes. Per-phase guides and synthetic ML practice complement the English material. Recall is self-assessed and weekly results are separate from per-lesson assessments. No new database migration or external AI calls.
- Verified npm run typecheck, lint, build, test:unit (79 passed), and 13 isolated PostgreSQL course, productivity and insights tests. Vite still reports a large ELK dependency chunk. Browser coverage uses Chrome and a 380px viewport.
- Final Chrome run passed all three e2e/ai-course.spec.ts tests after keeping a synchronous text draft during navigation. Also verified rapid typing and clearing both search fields in the live local app.

## 2026-12-21 · Telegram bot

- apps/api/src/services/telegram.ts runs long polling and a one-minute reminder check when `TELEGRAM_BOT_TOKEN` is set. telegram-bot.ts handles /today, /plan, /add, /note, /quiz, /habits and /review, the buttons, and the morning, block, interview and evening messages. Only `TELEGRAM_USER_ID` in a private chat gets data. Without it the bot only tells the sender their id.
- New table TelegramReminder (migration 20261221100000_telegram_reminders, additive) records sent reminders so restarts never repeat them. Mistake grading moved to services/mistakes.ts and is shared by the review route and the quiz.
- The quick-add parser moved from apps/web to packages/shared/src/quick-parse.ts, with `parseChatTask` adding aaj/kal/parso and times. Env, docker-compose, .env.example, README, DATABASE and TROUBLESHOOTING are updated.
- Verified npm run lint, typecheck, test:unit (shared 81 including 4 new parser tests, web 2 after the parser tests moved), build, and the full API suite (87 passed, including 6 bot tests in apps/api/test/telegram.test.ts) against the isolated test database. The new migration is applied to the local database after a pg_dump backup. A built server with an invalid token kept serving and logged one clear message without the token.
- Not verified: a real bot account, since no token was configured. Limits: the bot runs only while the PC runs the app; one owner; reminders are checked once a minute; a quiz answer is not a test attempt and does not count toward accuracy; plan previews are kept in memory for 30 minutes.
