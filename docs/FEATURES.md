# Module specification
| Module | Required workflows | Acceptance signal |
|---|---|---|
| Dashboard | Today tasks, due revisions, study minutes, roadmap completion, job follow-ups, upcoming tests, quick add | Real data; zeros/empty states for new user |
| Roadmaps | Create/edit/archive roadmap, ordered subjects and topics, status, priority, notes, resources, target dates | Reordering and progress persist; completion updates rollups |
| Exam | Exam overview, 60-day calendar, technical/general checklist, source links, eligibility task, mock score history | Rebase plan dates without losing completions; section totals visible |
| Assessments | Manual/import question bank, reviewed MCQs, topic tests, full mock, timer, resume, submit, solutions, mistake library | 80 technical/20 general for full mock; correct scoring; insufficient bank clearly reported |
| DSA | Problem CRUD, URL, difficulty, patterns, attempt history, intuition, code, complexity, solution status, due review | Distinguish attempted/solved/mastered; filter and search |
| System design | Roadmap, markdown notes, diagrams (Mermaid text), case studies, HLD/LLD, interview prompts | Track understanding and revision separately |
| AI learning | Roadmap, experiments, project links, evaluation notes, resources | No paid key required |
| Jobs | Table/Kanban, add/edit/archive, stages Saved/Applied/Screening/Interview/Offer/Rejected/Withdrawn, interview rounds, resume reference, follow-up | Status history, filters, overdue reminders; no automatic applying |
| Planner | Daily/weekly view, tasks, priority, estimate, time block, recurring templates, reschedule, goals | Time budget warning; no duplicate recurrence |
| Focus | Start/pause/resume/finish session, manual log, topic link | Persist timestamps, no double counting, recover on refresh |
| Habits | Custom habits and schedule, check-in, rest days, streaks | Scheduled rest days do not break streak |
| Projects | Projects, milestones, backlog, repo/deploy links | Completion derived from milestones |
| Notes/resources | Markdown, code snippets, tags, URL, links to entities, global search | Sanitize render; no unsafe HTML |
| Analytics | Daily/weekly/monthly time, completions, heatmap, score trend, job funnel | Date filters and timezone consistent; no invented data |
| AI assistant | Optional suggestions, quiz drafts, weekly recap, context preview | Opt-in; no silent sending of notes; editable output; disabled without key |
| Settings | Theme, timezone, daily targets, backup/export/import, password change | Private export, restore preview and validation |
## Cross-module behavior
Topic completion schedules review at 1,3,7,15,30 days; completing a review advances the next interval, not the whole topic status. Link tasks to topic/project/job as applicable. Log study sessions once, aggregate by local date. All modules support search/filter and accessible keyboard controls. Daily score weights task 30%, learning 25%, practice 20%, habits 15%, career 10%; exclude unplanned categories and renormalize, cap at 100, show inputs; score is optional.
