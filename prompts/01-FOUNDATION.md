# Phase 1 — Foundation & UI
Read AGENTS.md and docs/PRD.md, FEATURES.md, ARCHITECTURE.md, DATABASE.md, API.md, UI_DESIGN.md, TESTING.md, PROGRESS.md. Inspect existing code and phase dependencies; do not discard working implementation.
## Implement
Scaffold workspaces, PostgreSQL Compose, migrations, secure single-owner login/session, protected shell, theme, basic dashboard with real empty state.
Use shared validation, migrations and real persistence. Add/update API contracts and tests. Include loading/error/empty states and responsive UI.
## Acceptance gate
Login/logout, unauthorized requests blocked, mobile shell, build and DB smoke test.
Run lint/typecheck/tests/build. Report failures, update PROGRESS.md and README commands if changed. Stop here; do not start next phase.
