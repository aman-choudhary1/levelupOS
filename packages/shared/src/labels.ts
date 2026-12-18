/** Human-readable labels shared by API (exports/insights) and UI. */
export const JOB_STATUS_ORDER = ['SAVED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN'] as const;
export const JOB_STATUS_LABEL: Record<string, string> = {
  SAVED: 'Saved',
  APPLIED: 'Applied',
  SCREENING: 'Screening',
  INTERVIEW: 'Interview',
  OFFER: 'Offer',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};
export const TOPIC_STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: 'Not started',
  LEARNING: 'Learning',
  COMPLETED: 'Completed',
  MASTERED: 'Mastered',
};
export const ROADMAP_KIND_LABEL: Record<string, string> = {
  EXAM: 'Exam',
  DSA: 'DSA',
  SYSTEM_DESIGN: 'System Design',
  AI: 'AI Engineering',
  CUSTOM: 'Custom',
};
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const EXPORT_SCHEMA_VERSION = 1;
