# Development roadmap

## Phase 1: Foundation & UI
Scaffold workspaces, PostgreSQL Compose, migrations, secure single-owner login/session, protected shell, theme, basic dashboard with real empty state.

Exit gate: Login/logout, unauthorized requests blocked, mobile shell, build and DB smoke test.

## Phase 2: Universal Learning Engine
Implement roadmap/subject/topic CRUD, progress, resources, notes links, study sessions, revision scheduler, import exam seed and 60-day plan. Dashboard shows actual progress.

Exit gate: Seed twice without duplicates or progress reset; rebase remaining plan; completion/revision transaction; timer recovery.

## Phase 3: CSPDCL Exam Module
Add exam overview, technical/general syllabus, manual question bank/import, reviewed question workflow, topic quizzes, timed 80/20 mocks, scoring, results, mistakes, interview checklist, source references.

Exit gate: Correct +1/-0.25/0, deadline enforcement, answer-key isolation, insufficient questions state, idempotent submit.

## Phase 4: Career Learning
Seed DSA/system design/AI roadmaps; implement DSA problem attempt tracker, code and complexity notes, learning pages and resource links.

Exit gate: Solve/review states persist, progress and filters correct; seed idempotent.

## Phase 5: Job Application Tracker
Implement career CRUD, table/Kanban, status events, interview rounds, follow-ups, filters, resume reference.

Exit gate: Moving stage persists, follow-up appears on dashboard, history preserved, no automatic submission.

## Phase 6: Personal Productivity
Tasks, goals, planner calendar, recurring templates, habits/rest, projects, daily journal, notes, search and focus UI.

Exit gate: Recurrence idempotent, no duplicate sessions, scheduled rest days handled, mobile usability.

## Phase 7: Analytics
Date-filtered study trends, heatmap, subject progress, mock score history, career funnel, optional weighted productivity score and weekly review.

Exit gate: Compare against known fixtures, local date boundaries, no fake data, empty state.

## Phase 8: Optional AI Assistant
Add disabled-by-default assistant with opt-in context, draft quizzes/plan/review, model config, rate limits and cost controls.

Exit gate: Works without API key; errors/timeouts handled; no secret exposure or automatic data mutation.

## Phase 9: Production & Backup
Versioned export/import preview, security review, Docker production setup, deployment docs, accessibility, E2E regression, performance review.

Exit gate: Restore test, owner isolation, CSRF, mobile/desktop E2E, build passes; no deployment without approval.

Prioritize Phase 2 exam usability before expanding. Timeline is not a commitment; never delay actual exam study for extra UI polish.
