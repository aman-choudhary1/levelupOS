# UI design system
Premium calm dark productivity workspace, not a noisy gaming dashboard. Default dark: background #0B1120, surface #172033, sidebar #111827, primary #6366F1, teal #14B8A6, amber #F59E0B, alert #F43F5E, text #F8FAFC, secondary #94A3B8. Light: background #F5F7FB, surface #FFFFFF, text #172033, primary #4338CA. Verify contrast, never use color alone. Typography system/Inter fallback, 8px spacing grid, 10–14px radii, restrained shadows, no rotating animations. Reduced-motion support.
## Shell
Desktop 240px collapsible sidebar, top bar with global search, quick add, date, theme and profile. Mobile drawer and responsive cards; touch targets 44px. Routes /dashboard, /planner, /learn, /learn/:id, /exam, /exam/tests, /exam/attempt/:id, /dsa, /system-design, /ai-learning, /jobs, /projects, /habits, /notes, /analytics, /settings. Protected routes and login.
## Dashboard
Top welcome + quick add; four KPI cards (today study minutes, tasks, due reviews, job follow-ups), active learning progress, today priorities, study heatmap, weekly minutes chart, upcoming tests/interviews. New account shows real zero values and action-oriented empty states. Charts with accessible text/table alternative.
## Learning workspace
Roadmap header (progress, date, edit); subject tree with expandable topics; content pane with status, notes, resources, practice and next review; filters; mobile single-column. Exam tabs Overview/Syllabus/60-Day Plan/Practice/Mocks/Mistakes/Interview/Sources. Display provisional syllabus notice. Timer sticky, section navigator, answer status legend, confirm submission. Results show net marks and topic weaknesses.
## Career and planner
Jobs Kanban with list fallback and accessible status menu; detail drawer with timeline and follow-ups; planner calendar/list, quick tasks, time budget, focus timer. Use dialogs for destructive actions, clear validation and toast for successful saves; skeleton loading and retry errors. Never use fake sample stats in production.
## Quality
Use semantic labels, focus states, keyboard navigation, reduced motion, responsive from 360px to 1440px. Avoid full-page overflow except deliberate table scroll. Each screen has loading/error/empty/success states.
