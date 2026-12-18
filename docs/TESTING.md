# Testing and release gates
Every phase: lint, typecheck, unit tests, relevant integration tests, build; record actual commands/results. Use isolated test PostgreSQL database, never reset production. Playwright for desktop/mobile and login flows.
## Critical cases
- Auth: wrong password, cookie flags, session expiry/logout, rate limits, CSRF, ownership across all CRUD, invalid nested IDs.
- Seeds: run twice, counts stable, user progress and custom notes preserved; malformed JSON rejected.
- Roadmaps: completion denominator excludes archived items; no division by zero; rebase preserves completed days; revision due dates local timezone.
- Exam: 88 correct/7 wrong/5 skipped = 86.25; all wrong = -25 (unless official rule later changes); all skipped = 0; unanswered remains null; 80/20 full mock; duplicate submit same result; deadline server-enforced; no answer key before submit; immutable snapshot after editing question; insufficient bank not faked.
- Sessions: pause/resume, refresh, finish twice, overlapping session policy, midnight boundary; dashboard equals underlying logs.
- Jobs: status history, follow-up due, archive, search filters; no external application submitted.
- Habits: scheduled rest, timezone date, duplicate log upsert; planner recurring tasks unique.
- Analytics: compare to deterministic fixtures, weighted score renormalization, no-data display.
- Backup: export excludes secrets, import preview, invalid version rejects, transaction rollback, round-trip test.
- UI: keyboard, contrast, screen reader labels, reduced motion, 360/768/1440 widths, error and retry flows.
## Definition of done
All requested behaviors connected to actual data; tests pass or failures documented with blockers; migrations and setup reproducible; README and PROGRESS updated; no next phase automatically.

## CSPDCL tutor coverage

- `apps/api/test/exam-tutor.test.ts` covers the full curriculum inventory, exact topic mappings, the day split, session budgets, every tutor mode, diagnostic scoring, report schema and scope checks, preview and confirmation, concurrent duplicates, stale imports, cross-owner rejection, local-date reviews, preserved progress and rest-date rescheduling.
- `packages/shared/test/exam-plan.test.ts` covers the configured mastery threshold, evidence from repeated assessments, budgets and backlog movement.
- `e2e/exam-plan.spec.ts` exercises full prompt copying and the confirmed report import in the browser. `e2e/mobile.spec.ts` exercises prompt generation at a mobile viewport.

## CSPDCL plan v2 coverage
- Shared: `packages/shared/test/exam-plan.test.ts` — mastery classification, adaptive MCQ, breakdown templates and a budget property test (60–420 min), rescheduling (absorb/shift/none).
- API: `apps/api/test/examplan.test.ts` — data audit (40/6/14, each technical topic once, general ≥2×, reviewed spot-checks, malformed plan rejected), migration preserves DONE/edited days/dates/topic fields/question topics, settings, mastery from real answers + adaptive MCQs, reschedule apply, stratified diagnostic, idempotent cumulative test on covered topics, verification flag, full-mock pattern.
- E2E: `e2e/exam-plan.spec.ts` — plan UI, sessions, budget change, reschedule preview, diagnostic, subject analytics, topic depth/verification.

