# REST API v1
Base /api/v1. JSON response {data: ...}; list {data:[...],meta:{page,pageSize,total}}; error {error:{code,message,fieldErrors?}}. 400 invalid, 401 unauthenticated, 404 absent/not-owned, 409 conflict, 429 rate limit. Validate all path/query/body fields using shared Zod. All endpoints except login/health require owner session. Mutations use CSRF/Origin protection.
| Method | Path | Contract |
|---|---|---|
| GET | /health | minimal service status |
| POST | /auth/login | email,password → session cookie, safe profile |
| POST | /auth/logout | revoke session |
| GET | /auth/me | safe profile |
| PATCH | /settings | timezone, theme, dailyMinutes, weights |
| POST | /auth/password | currentPassword,newPassword |
| GET/POST | /roadmaps | list/create title,kind,startDate |
| GET/PATCH/DELETE | /roadmaps/:id | nested summary/update/archive |
| POST | /roadmaps/:id/subjects | title,order,priority |
| PATCH/DELETE | /subjects/:id | metadata/archive |
| POST | /subjects/:id/topics | title,details,order |
| PATCH/DELETE | /topics/:id | status,details,order; revision transaction |
| POST | /roadmaps/:id/rebase | startDate; preview then apply remaining plan |
| GET | /roadmaps/:id/plan | day-wise schedule |
| GET | /revisions?dueBefore= | due list |
| POST | /revisions/:id/complete | rating; schedule next |
| GET/POST | /questions | filtered list/create question, options, answer, source |
| PATCH/DELETE | /questions/:id | edit/archive |
| POST | /questions/import | validated JSON, preview flag |
| POST | /tests | type, filters, count, duration, scoring |
| POST | /tests/:id/attempts | create immutable snapshot, deadline |
| GET | /attempts/:id | safe questions and saved choices; no answers until submitted |
| PUT | /attempts/:id/answers/:key | selectedOptionKey or null, idempotent |
| POST | /attempts/:id/submit | server scores; idempotent |
| GET | /attempts/:id/results | score and solutions after submission |
| GET | /dashboard?date= | derived totals, next actions |
| GET | /analytics?from=&to= | local-date series and counts |
| GET | /search?q= | owner-scoped notes/topics/jobs/problems |
| GET/POST | /backup/export, /backup/import | versioned JSON export / preview or validated restore |
CRUD convention: GET/POST collection, GET/PATCH/DELETE /:id for tasks, goals, resources, notes, jobs, projects, habits, dsa-problems, daily-reviews. Nested endpoints POST /jobs/:id/interviews, PATCH /interviews/:id, POST /jobs/:id/status (history), POST /dsa-problems/:id/attempts, POST /habits/:id/logs (date/status upsert), POST /projects/:id/milestones, PATCH /milestones/:id. Sessions: POST /study-sessions/start, POST /study-sessions/:id/pause|resume|finish, POST /study-sessions/manual, GET /study-sessions. Validate one active session per owner. Optional POST /ai/suggest and /ai/quiz-draft require explicit context and opt-in; return drafts only. Add pagination max 100 and filters; document concrete schemas in OpenAPI during each phase.

## CSPDCL plan v2 (added 2026-12-08)
| Method | Path | Purpose |
|---|---|---|
| GET | /exam/plan | 60 days with phase, objective, core/backlog/general topics (incl. mastery, source, difficulty, depth, MCQ availability), session breakdown within the daily budget, checkpoint test status, coverage, mastery counts, exam buffer |
| PATCH | /exam/plan/settings | { startDate?, dailyMinutes? (60–720), examDate? } — start moves only unfinished days |
| POST | /exam/plan/reschedule | { strategy: 'absorb' or 'shift', apply } — preview or apply; absorb moves missed learning days into upcoming checkpoints, shift moves pending days; DONE/SKIPPED days never change |
| POST | /exam/checkpoint/:planDayId/test | Idempotent cumulative test (≤50 Q, 60 min, −0.25) on topics scheduled before the checkpoint + its backlog |
| POST | /tests { type: 'DIAGNOSTIC' } | Stratified 50-Q diagnostic: 40 technical across subjects + 10 general (drafts allowed, reviewed first) |
| GET | /exam/subject-performance | Per subject: answered, accuracy, net marks per attempted question, mastery distribution, last 6 test trend |
| PATCH | /topics/:id/verification | { officiallyVerified } — owner-only flag after checking the official syllabus |
| POST | /exam/mastery/recompute | Recompute mastery (also runs after every submit and on plan views) |

## CSPDCL tutor and schedule

| Method | Path | Purpose |
|---|---|---|
| GET | /exam/tutor?day=18 | Owner’s current or selected day, assigned units, actual timer minutes, due reviews, import history and practice analytics |
| POST | /exam/tutor/:day/prompt | Generate a scoped prompt and an owner-bound session ID from the mode, teaching language and difficulty |
| POST | /exam/tutor/import | Submit a version 1 report for preview. Resubmit with the returned confirmation digest to apply the exact report |
| GET | /exam/curriculum-audit | Baseline syllabus units, provenance, estimated duration and budget conflicts |
| POST | /exam/plan/rest | Reserve an inclusive local date range and move affected pending days |
| PATCH | /exam/plan/day/:id/date | Move one pending day to an available date and record the change |

Plan settings also accept `masteryThreshold` from 60 to 100. The default is 85. The tutor records imported assessments as practice and keeps them separate from portal test evidence.


## DSA sheet import (added 2026-12-14)
| Method | Path | Purpose |
|---|---|---|
| POST | /dsa-problems/import | `{ problems[], archiveMissing = true, apply = false }` — rows come from `parseDsaSheet` (browser reads .xlsx/.csv/paste). `apply: false` previews counts only. Matches existing problems by any link, then title; status only moves up; problems not in the sheet are archived (never deleted) when `archiveMissing`. Returns `{ created, updated, unchanged, markedSolved, restored, archived, archivedTitles }`. |

`GET /dsa-problems` is ordered by sheet order, then creation time, and includes `links`, `sheetSection`, `sheetOrder`, `importedAt`.

## English & confidence (added 2026-12-15)
| Method | Path | Purpose |
|---|---|---|
| GET | /english/overview | Streak, today's minutes, averages (last 10 vs previous 10 scorable answers), 30-day minutes, last 20 scores, readiness by category, phrases due, prompt of the day (least-practised question). Seeds the starter set once. |
| GET/POST/PATCH | /english/questions[/:id] | Question bank; PATCH `answer` (Markdown), `ready`, `favorite`, `framework`, `archived`. |
| GET | /english/mock?count&focus | Mock set: one introduction first, then a round-robin across categories. |
| GET/POST/DELETE | /english/attempts[/:id] | Speaking attempts. Server recomputes words, WPM, fillers, hedges and score from `transcript` + `durationSeconds` (+ optional self `rating`). Audio is never uploaded. |
| GET/POST/PATCH | /english/phrases[/:id] | Phrase/word/correction notebook (`scope=due` or `all`). |
| POST | /english/phrases/:id/review | `{ grade: again | good | easy }` → 1 · 3 · 7 · 15 · 30-day intervals. |
| POST | /english/feedback | Optional AI coaching. `confirmed: false` returns exactly what would be sent; `true` sends only the question + transcript (needs AI env; rate-limited and logged in AiUsage). |

## Mission control, "Now", mistake review, automatic backups (added 2026-12-15)
| Method | Path | Notes |
|---|---|---|
| GET | `/readiness` | `{ today, exam{score, parts[], estimate, behindDays, examDate, daysToExam, answered, subjects[]}, interview{score, parts[], upcoming[]}, actions[], counts }`. Scores are weighted sums of named parts (`value` null = no data yet, weight redistributed). `estimate` appears after 40+ answered questions and is your own practice trend, not an official prediction. |
| GET | `/now` | `mode: current` (a planned block is running), `next` (one starts within 20 min) or `suggest` (top-ranked action plus alternatives). |
| GET | `/mistakes/review?scope=due\|all` | Due = `nextReviewDate ≤ today`, or never reviewed and logged before today. |
| POST | `/mistakes/:id/review` | `{ grade: again\|good\|easy }` → 1·3·7·15·30-day ladder; passing the last step sets `resolvedAt`. |
| GET | `/backup/auto` | Status: enabled, folder, keep, your files, last run/error. |
| POST | `/backup/auto/run` | Back up now. |
| GET | `/backup/auto/:name` | Download one of your automatic backups as a normal JSON export (restore it via `/backup/import`). |

## AI from Scratch course (added 2026-12-15)
| Method | Path | Notes |
|---|---|---|
| GET | `/courses/ai-from-scratch` | `{installed:false, …}` or `{installed:true, roadmapId, meta{path, autoRevisions}, phases[{lessons[]}], next, stats}` |
| POST | `/courses/ai-from-scratch/install` | Idempotent; returns `{ added, roadmapId }` |
| PATCH | `/courses/ai-from-scratch/settings` | `{ path?: 'job'\|'all', autoRevisions?: boolean }` |
