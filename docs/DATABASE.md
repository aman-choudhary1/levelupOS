# Database contract (logical schema)
Use UUID primary keys, timestamps createdAt/updatedAt, ownerId FK for owner-scoped entities (including through parents), indexes on ownerId + status/dueDate and unique stable seed keys per owner. Enums or constrained values; cascade only owned dependent rows; archive user content rather than deleting by default.
| Entity | Core fields / relations |
|---|---|
| User | email unique, passwordHash, timezone, theme, dailyMinutes |
| Session | userId, tokenHash unique, expiresAt, revokedAt |
| Goal | ownerId, title, targetDate, status, targetMetric |
| Roadmap | ownerId, seedKey, title, kind EXAM/DSA/SYSTEM_DESIGN/AI/CUSTOM, status, startDate |
| Subject | roadmapId, seedKey, title, order, priority |
| Topic | subjectId, seedKey, title, details, order, status NOT_STARTED/LEARNING/COMPLETED/MASTERED, completedAt |
| PlanDay | roadmapId, date, order, title, topic references via PlanDayTopic join, status |
| Resource | ownerId, title, url, type, topicId optional |
| Revision | topicId or dsaProblemId (exactly one), dueDate, intervalIndex, completedAt, rating |
| Task | ownerId, title, status, priority, dueDate, plannedStart, estimatedMinutes, topicId/projectId/jobId optional, recurrenceKey |
| StudySession | ownerId, topicId optional, taskId optional, startedAt, endedAt, activeSeconds, status, lastResumedAt |
| Question | ownerId, topicId optional, section TECHNICAL/GENERAL, stem, explanation, sourceLabel, reviewStatus |
| QuestionOption | questionId, text, order, isCorrect (exactly one for single choice) |
| Test | ownerId, title, type, durationSeconds, scoringRules JSON |
| TestQuestion | testId, questionId, order, unique(testId,order) |
| TestAttempt | testId, ownerId, startedAt, deadlineAt, submittedAt, status, score, snapshot JSON |
| TestAnswer | attemptId, question snapshot key, selectedOptionKey nullable, unique(attemptId,key) |
| Mistake | ownerId, attemptId optional, questionKey, explanation, resolvedAt |
| DsaProblem | ownerId, seedKey, topicId, title, url, difficulty, patterns, status, intuition, code, timeComplexity, spaceComplexity |
| DsaAttempt | problemId, attemptedAt, result, durationSeconds, notes |
| JobApplication | ownerId, company, role, location, url, description, salaryText, status, appliedDate, followUpDate, resumeRef, notes |
| JobStatusEvent | jobId, fromStatus, toStatus, changedAt |
| InterviewRound | jobId, name, scheduledAt, outcome, notes |
| Project | ownerId, title, description, status, repoUrl, deploymentUrl |
| Milestone | projectId, title, dueDate, status |
| Habit | ownerId, title, scheduledWeekdays, active |
| HabitLog | habitId, date, status DONE/SKIPPED/REST, unique(habitId,date) |
| Note | ownerId, title, markdown, tags, topicId optional |
| DailyReview | ownerId, date, highlights, obstacles, nextSteps, unique(ownerId,date) |
| Settings | ownerId unique, preferences JSON, scoreWeights JSON |
| TelegramReminder | ownerId, key, sentAt, primary key (ownerId, key). Bot reminders already sent; pruned after 14 days and not exported |
## Invariants
Use explicit FKs for optional links and validate owner consistency. Index roadmap/subject order and revision due dates. Store immutable question/scoring snapshots at attempt creation (including answer keys server-only). Store score in quarter-mark integer units or Decimal to avoid rounding error. Never return correct option until submission. For full mock, choose only reviewed questions with enough unique items; validate 80/20. Seed metadata by stable keys; preserve topic status, dates and user edits. Export versioned JSON excluding auth hashes/tokens/API keys; import transactionally with schema validation and preview. Use migrations rather than destructive reset.

## CSPDCL plan v2 additions (migration `exam_plan_v2`, additive only)
- **Topic**: `difficulty`, `depth`, `officiallyVerified` (owner-set only), `mastery` (MasteryState), `masteryAccuracy` (last 20 answers), `masteryAnswered`, `masteryUpdatedAt`.
- **PlanDay**: `phase` (learning/checkpoint/final), `objective`, `checkpoint` (1–6), `customized` (owner edited title/notes → never overwritten by seeds).
- **PlanDayTopic**: `role` (core/general/revision/backlog), `carriedFromDay`.
- **TestType** adds `CUMULATIVE`; **MasteryState** enum.
- Mastery rules: ≥5 answers <60% or an overdue review → Revision required (only if studied); ≥8 answers ≥80% → Mastered; completion checkbox alone → at most Practice pending.
- Seed upgrade: creates missing days, rewrites only PENDING & non-customized days, keeps backlog links, never moves dates, never overwrites topic fields or question topics you set. `validatePlan` fails the seed if any technical topic is missing/duplicated, a general topic appears <2×, a learning day is empty, or a prerequisite is scheduled later.

## CSPDCL plan v3

- `ExamTutorSession` stores the owner, study day, generated mode and permitted atomic IDs. Confirmed imports store the validated report and import time. A conditional update inside a serializable transaction prevents duplicate imports. Backups include confirmed reports.
- `PlanDay.scheduleHistory` records date changes and checkpoint transfers. Rest dates and the mastery threshold live in owner preferences. Existing dates, completed days, notes, topic records and assessment snapshots survive the starter-content upgrade.
- `data/exam-curriculum.json` maps stable syllabus topic keys to the complete working curriculum. Subtopic IDs stay stable when a unit is moved to a different baseline day.


## DSA sheet import (migration `dsa_sheet_import`, additive only)
- **DsaProblem**: `links` (extra links, e.g. Link 2/3), `sheetSection` (pattern heading), `sheetOrder` (position in the sheet), `importedAt`. Index `(ownerId, sheetOrder)`.
- Sheet rows marked Done get `solvedAt = importedAt` and no retroactive reviews; problems solved in the app afterwards get the usual 1/3/7/15/30-day reviews.

## English & confidence (migration `english_practice`, new tables only)
- **EnglishQuestion** (`ownerId`, `seedKey`, `category`, `framework` STAR/PREP/PPF/FREE, `question`, `tips`, `answer`, `ready`, `favorite`, `customized`, `archivedAt`) — starter set from `data/english-starter.json`, added once with `skipDuplicates`; your edits are never overwritten.
- **SpeakingAttempt** (`mode` practice/mock/free, `mockId`, `durationSeconds`, `transcript`, `words`, `wpm`, `fillerCount`, `fillersPerMinute`, `hedgeCount`, `metrics` JSON, `rating` JSON, `score`, `notes`). Attempts without transcript and rating count as practice time but not in averages.
- **EnglishPhrase** (`kind` phrase/word/correction, `text`, `meaning`, `example`, `intervalIndex`, `dueDate`, `reviewCount`). Starter phrases are spread 6 per day.
- All three are included in backup export/restore.

## Mistake review (migration `mistake_review`, additive only)
- **Mistake** gains `reviewIndex` (0), `nextReviewDate` (date, null = not reviewed yet), `reviewCount` (0), `lastReviewedAt`. Existing mistakes keep all data; they become due the day after they were logged.

## Automatic backups (no schema change)
- When `AUTO_BACKUP=true` (default) the API writes `levelup-<owner8>-<YYYY-MM-DD>.json.gz` (the same versioned export as Settings → Export) to `AUTO_BACKUP_DIR` (default `backups/auto`, gitignored) once a day, checked hourly, keeping the newest `AUTO_BACKUP_KEEP` (default 30) per owner. Disabled in tests.
