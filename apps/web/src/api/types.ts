/* Response shapes from the API (dates arrive as ISO strings; date-only fields as YYYY-MM-DD). */
export type TopicStatus = 'NOT_STARTED' | 'LEARNING' | 'COMPLETED' | 'MASTERED';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type RoadmapKind = 'EXAM' | 'DSA' | 'SYSTEM_DESIGN' | 'AI' | 'CUSTOM';
export type JobStatus = 'SAVED' | 'APPLIED' | 'SCREENING' | 'INTERVIEW' | 'OFFER' | 'REJECTED' | 'WITHDRAWN';
export type TaskStatus = 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
export type TaskCategory = 'STUDY' | 'PRACTICE' | 'CAREER' | 'PROJECT' | 'PERSONAL' | 'HEALTH';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type DsaStatus = 'NOT_STARTED' | 'ATTEMPTED' | 'SOLVED' | 'MASTERED';
export type Section = 'TECHNICAL' | 'GENERAL';

export interface User {
  id: string;
  email: string;
  name: string;
  timezone: string;
  theme: 'dark' | 'light' | 'system';
  dailyMinutes: number;
}
export interface Progress {
  total: number;
  completed: number;
  mastered: number;
  learning: number;
  percent: number;
}
export interface RoadmapSummary {
  id: string;
  seedKey: string | null;
  title: string;
  description: string | null;
  kind: RoadmapKind;
  status: string;
  startDate: string | null;
  targetDate: string | null;
  color: string | null;
  subjectCount: number;
  progress: Progress;
  meta: Record<string, unknown>;
}
export interface Topic {
  id: string;
  subjectId: string;
  parentId: string | null;
  title: string;
  details: string | null;
  notes: string | null;
  provenance: string | null;
  order: number;
  status: TopicStatus;
  confidence: number | null;
  priority: Priority | null;
  targetDate: string | null;
  estimatedMinutes: number | null;
  completedAt: string | null;
  archivedAt: string | null;
  difficulty?: Difficulty | null;
  depth?: string | null;
  officiallyVerified?: boolean;
  mastery?: 'NOT_STARTED' | 'LEARNING' | 'PRACTICE_PENDING' | 'REVISION_REQUIRED' | 'MASTERED';
  masteryAccuracy?: number | null;
  masteryAnswered?: number;
  nextRevision?: string | null;
  prerequisiteIds?: string[];
  studyMinutes?: number;
  _count?: { resources: number; notesLinked: number; questions: number; dsaProblems: number };
}
export interface Subject {
  id: string;
  roadmapId: string;
  title: string;
  description: string | null;
  order: number;
  priority: Priority | null;
  section: Section | null;
  targetDate: string | null;
  archivedAt: string | null;
  meta: Record<string, unknown>;
  topics: Topic[];
  progress: Progress;
}
export interface RoadmapDetail extends Omit<RoadmapSummary, 'subjectCount'> {
  subjects: Subject[];
  studyMinutes: number;
}
export interface Resource {
  id: string;
  title: string;
  url: string | null;
  type: string;
  category: string | null;
  tags: string[];
  notes: string | null;
  completed: boolean;
  topicId: string | null;
  roadmapId: string | null;
  topic?: { id: string; title: string } | null;
  roadmap?: { id: string; title: string } | null;
}
export interface Revision {
  id: string;
  dueDate: string;
  intervalIndex: number;
  completedAt: string | null;
  rating: string | null;
  topic: { id: string; title: string; subject: { title: string; roadmap: { id: string; title: string; kind?: string } } } | null;
  dsaProblem: { id: string; title: string; difficulty?: Difficulty; url?: string | null } | null;
}
export interface PlanDay {
  id: string;
  dayNumber: number;
  date: string;
  title: string;
  subjectLabel: string | null;
  kind: string;
  practiceTarget: number;
  generalFocus: string | null;
  generalMinutes: number | null;
  dailyMinutes: number | null;
  notes: string | null;
  status: 'PENDING' | 'DONE' | 'SKIPPED';
  topics: { id: string; title: string; status: TopicStatus }[];
}
export interface StudySession {
  id: string;
  kind: 'FOCUS' | 'POMODORO' | 'MANUAL';
  status: 'ACTIVE' | 'PAUSED' | 'FINISHED';
  category: TaskCategory;
  label: string | null;
  startedAt: string;
  endedAt: string | null;
  activeSeconds: number;
  elapsedSeconds: number;
  plannedSeconds: number | null;
  lastResumedAt: string | null;
  notes: string | null;
  topic: { id: string; title: string } | null;
  task: { id: string; title: string } | null;
  dsaProblem: { id: string; title: string } | null;
}
export interface QuestionOption {
  id: string;
  text: string;
  order: number;
  isCorrect: boolean;
}
export interface Question {
  id: string;
  section: Section;
  stem: string;
  explanation: string | null;
  sourceLabel: string;
  provenance: string;
  reviewStatus: 'DRAFT' | 'REVIEWED' | 'REJECTED';
  difficulty: Difficulty | null;
  topicId: string | null;
  subjectId: string | null;
  options: QuestionOption[];
  topic: { id: string; title: string; subject: { id: string; title: string } } | null;
  subject: { id: string; title: string } | null;
}
export interface TestSummary {
  id: string;
  title: string;
  type: string;
  durationSeconds: number;
  createdAt: string;
  _count: { questions: number };
  attempts: { id: string; status: string; startedAt: string; submittedAt: string | null; score: number | null; maxScore: number; deadlineAt: string }[];
}
export interface AttemptView {
  id: string;
  status: 'IN_PROGRESS' | 'SUBMITTED';
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  serverNow: string;
  test: { id: string; title: string; type: string; durationSeconds: number };
  scoring: { correct: number; wrong: number; unanswered: number };
  questions: { key: string; section: Section; stem: string; options: { key: string; text: string }[]; topicTitle: string | null; subjectTitle: string | null; sourceLabel: string }[];
  answers: Record<string, { selectedOptionKey: string | null; flagged: boolean }>;
  score?: number;
}
export interface ResultGroup {
  name: string;
  correct: number;
  wrong: number;
  skipped: number;
  total: number;
  net: number;
  accuracy: number | null;
}
export interface AttemptResults {
  id: string;
  test: { id: string; title: string; type: string };
  startedAt: string;
  submittedAt: string;
  durationSeconds: number | null;
  score: number;
  maxScore: number;
  correct: number;
  wrong: number;
  skipped: number;
  bySection: ResultGroup[];
  bySubject: ResultGroup[];
  byTopic: ResultGroup[];
  questions: {
    key: string;
    questionId: string;
    section: Section;
    stem: string;
    options: { key: string; text: string }[];
    correctKey: string;
    explanation: string | null;
    topicTitle: string | null;
    subjectTitle: string | null;
    sourceLabel: string;
    selectedOptionKey: string | null;
    outcome: 'CORRECT' | 'WRONG' | 'SKIPPED';
  }[];
}
export interface Mistake {
  id: string;
  source: string;
  title: string;
  yourAnswer: string | null;
  correctAnswer: string | null;
  explanation: string | null;
  note: string | null;
  resolvedAt: string | null;
  createdAt: string;
  reviewIndex?: number;
  reviewCount?: number;
  nextReviewDate?: string | null;
  lastReviewedAt?: string | null;
  topic: { id: string; title: string } | null;
  dsaProblem: { id: string; title: string } | null;
}
export interface ChecklistItem {
  id: string;
  title: string;
  details: string | null;
  done: boolean;
  order: number;
}
export interface Checklist {
  id: string;
  scope: string;
  title: string;
  items: ChecklistItem[];
}
export interface DsaProblem {
  id: string;
  title: string;
  url: string | null;
  links: string[];
  sheetSection: string | null;
  sheetOrder: number | null;
  importedAt: string | null;
  platform: string | null;
  difficulty: Difficulty;
  patterns: string[];
  status: DsaStatus;
  intuition: string | null;
  bruteForce: string | null;
  optimal: string | null;
  code?: string | null;
  hasCode?: boolean;
  language: string | null;
  timeComplexity: string | null;
  spaceComplexity: string | null;
  mistakes: string | null;
  notes: string | null;
  solvedAt: string | null;
  topicId: string | null;
  topic: { id: string; title: string } | null;
  lastAttempt?: { attemptedAt: string; result: string } | null;
  nextRevision?: { id: string; dueDate: string } | null;
  _count?: { attempts: number };
  attempts?: { id: string; attemptedAt: string; result: string; durationSeconds: number | null; usedHint: boolean; notes: string | null }[];
  revisions?: { id: string; dueDate: string; completedAt: string | null; intervalIndex: number }[];
}
export interface Interview {
  id: string;
  name: string;
  type: string | null;
  scheduledAt: string | null;
  outcome: 'PENDING' | 'PASSED' | 'FAILED' | 'CANCELLED';
  interviewer: string | null;
  feedback: string | null;
  notes: string | null;
}
export interface Job {
  id: string;
  company: string;
  role: string;
  location: string | null;
  workMode: string | null;
  url: string | null;
  description: string | null;
  salaryText: string | null;
  status: JobStatus;
  appliedDate: string | null;
  followUpDate: string | null;
  resumeRef: string | null;
  source: string | null;
  recruiterName: string | null;
  recruiterEmail: string | null;
  recruiterPhone: string | null;
  rejectionReason: string | null;
  offerAmount: string | null;
  offerDeadline: string | null;
  offerDecision: string | null;
  priority: Priority | null;
  notes: string | null;
  tags: string[];
  archivedAt: string | null;
  updatedAt: string;
  interviews: Interview[];
  events?: { id: string; fromStatus: JobStatus | null; toStatus: JobStatus; note: string | null; changedAt: string }[];
  tasks?: Task[];
}
export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  category: TaskCategory;
  dueDate: string | null;
  plannedStart: string | null;
  estimatedMinutes: number | null;
  tags: string[];
  topicId: string | null;
  projectId: string | null;
  jobId: string | null;
  goalId: string | null;
  recurringTemplateId: string | null;
  autoPlanDate?: string | null;
  autoKind?: string | null;
  completedAt: string | null;
  topic?: { id: string; title: string } | null;
  project?: { id: string; title: string } | null;
  job?: { id: string; company: string; role: string } | null;
  goal?: { id: string; title: string } | null;
}
export interface Recurring {
  id: string;
  title: string;
  priority: Priority;
  category: TaskCategory;
  estimatedMinutes: number | null;
  plannedTime: string | null;
  rule: { type: string; weekdays?: number[]; dayOfMonth?: number; everyDays?: number };
  startDate: string;
  endDate: string | null;
  active: boolean;
}
export interface Goal {
  id: string;
  title: string;
  description: string | null;
  targetDate: string | null;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED';
  horizon: string;
  metricLabel: string | null;
  targetValue: number | null;
  currentValue: number | null;
  roadmapId: string | null;
  roadmap: { id: string; title: string } | null;
  tasks: { id: string; title: string; status: TaskStatus; dueDate: string | null }[];
  progress: number;
}
export interface Project {
  id: string;
  title: string;
  description: string | null;
  status: 'IDEA' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
  repoUrl: string | null;
  deploymentUrl: string | null;
  notes: string | null;
  techStack: string[];
  startDate: string | null;
  targetDate: string | null;
  progress: number;
  milestoneCount?: number;
  milestonesDone?: number;
  openTasks?: number;
  nextMilestone?: { title: string; dueDate: string | null } | null;
  milestones?: { id: string; title: string; description: string | null; dueDate: string | null; status: 'OPEN' | 'DONE' }[];
  tasks?: Task[];
  notesLinked?: { id: string; title: string; updatedAt: string }[];
}
export interface Habit {
  id: string;
  title: string;
  description: string | null;
  category: string;
  scheduledWeekdays: number[];
  targetValue: number | null;
  unit: string | null;
  color: string | null;
  active: boolean;
  logs: { id: string; date: string; status: 'DONE' | 'SKIPPED' | 'REST'; value: number | null }[];
  streak: { current: number; best: number };
  consistency30: { scheduled: number; done: number; rate: number };
  totalDone: number;
}
export interface Note {
  id: string;
  title: string;
  markdown: string;
  kind: 'NOTE' | 'SNIPPET' | 'BOOKMARK';
  language: string | null;
  url: string | null;
  category: string | null;
  tags: string[];
  pinned: boolean;
  topicId: string | null;
  projectId: string | null;
  dsaProblemId: string | null;
  updatedAt: string;
  createdAt: string;
  excerpt?: string;
  topic?: { id: string; title: string } | null;
  project?: { id: string; title: string } | null;
  dsaProblem?: { id: string; title: string } | null;
  backlinks?: { id: string; title: string }[];
}
export interface ScoreComponent {
  key: string;
  weight: number;
  effectiveWeight: number;
  ratio: number;
  included: boolean;
  done: number;
  target: number;
}
export interface Score {
  date?: string;
  score: number | null;
  components: ScoreComponent[];
}
export interface NextAction {
  id: string;
  kind: string;
  title: string;
  detail: string;
  href: string;
}
export interface Dashboard {
  today: string;
  name: string;
  timezone: string;
  kpis: {
    todayMinutes: number;
    dailyMinutes: number;
    weekMinutes: number;
    weeklyHoursTarget: number;
    tasksDone: number;
    tasksTotal: number;
    overdueCount: number;
    dueRevisions: number;
    followUpsDue: number;
    studyStreak: number;
  };
  score: Score | null;
  level: { level: number; xp: number; progress: number; currentLevelXp: number; nextLevelXp: number };
  nextActions: NextAction[];
  todayTasks: Task[];
  revisions: Revision[];
  roadmaps: { id: string; title: string; kind: RoadmapKind; progress: Progress; color: string | null }[];
  weekly: { date: string; minutes: number }[];
  last30: { date: string; minutes: number }[];
  heatmap: { date: string; minutes: number }[];
  deadlines: { type: string; id: string; title: string; date: string | null; href: string }[];
  habitsToday: { id: string; title: string; category: string; color: string | null; status: 'DONE' | 'SKIPPED' | 'REST' | null }[];
  jobs: Record<string, number>;
  exam: {
    roadmapId: string;
    today: (Omit<PlanDay, 'topics' | 'subjectLabel' | 'generalMinutes' | 'dailyMinutes' | 'notes'> & { generalFocus: string | null }) | null;
    behindBy: number;
    examDate: string | null;
    daysToExam: number | null;
    planEnd: string | null;
    daysToPlanEnd: number | null;
  } | null;
  latestMock: { id: string; score: number; maxScore: number; submittedAt: string; test: { title: string; type: string } } | null;
  playlists: { id: string; title: string; thumbnailUrl: string | null; channelTitle: string | null; stats: PlaylistStats }[];
  widgets: string[];
}
export interface Preferences {
  growth?: import('@levelup/shared').Growth;
  dailyPracticeTarget: number;
  careerDailyTarget: number;
  weeklyStudyHoursTarget: number;
  pomodoroFocusMinutes: number;
  pomodoroBreakMinutes: number;
  pomodoroLongBreakMinutes: number;
  notifyRevisions: boolean;
  notifyFollowUps: boolean;
  notifyTasks: boolean;
  browserNotifications: boolean;
  showProductivityScore: boolean;
  dashboardWidgets: string[];
  examDate: string | null;
  weekStartsOn: 0 | 1;
  dayStartTime: string;
  dayEndTime: string;
  planBreakMinutes: number;
  maxFocusBlockMinutes: number;
  playlistMinutesPerDay: number;
  shutdownTime: string;
}
export interface SettingsData {
  user: User;
  preferences: Preferences;
  scoreWeights: { task: number; learning: number; practice: number; habits: number; career: number };
  ai: { configured: boolean; provider: string; model: string | null; dailyLimit: number };
}
export interface Notification {
  id: string;
  severity: 'info' | 'warning' | 'error';
  title: string;
  href: string;
}

export interface PlaylistStats {
  total: number;
  watched: number;
  remaining: number;
  totalSeconds: number;
  watchedSeconds: number;
  remainingSeconds: number;
  percent: number;
  next: { id: string; videoId: string; title: string; position: number } | null;
}
export interface PlaylistVideo {
  id: string;
  videoId: string;
  position: number;
  title: string;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  watched: boolean;
  watchedAt: string | null;
  removed: boolean;
  notes: string | null;
}
export interface Playlist {
  id: string;
  youtubeId: string;
  title: string;
  channelTitle: string | null;
  url: string;
  thumbnailUrl: string | null;
  category: string | null;
  notes: string | null;
  roadmapId: string | null;
  roadmap: { id: string; title: string } | null;
  logStudyTime: boolean;
  lastSyncedAt: string;
  archivedAt: string | null;
  updatedAt: string;
  stats: PlaylistStats;
  videos?: PlaylistVideo[];
}

/* ───── Daily productivity ───── */
export interface EnergyProfile {
  curve: number[];
  personalized: boolean;
  sessions: number;
  peakHours: number[];
  minutesByHour: number[];
}
export interface PlanBlock {
  key: string;
  title: string;
  minutes: number;
  intensity: 'deep' | 'light';
  priority: number;
  kind: string;
  category: TaskCategory;
  taskId?: string | null;
  topicId?: string | null;
  description?: string | null;
  start: number;
  end: number;
  part: number;
  parts: number;
  startAt: string;
  endAt: string;
}
export interface FixedBlock {
  start: number;
  end: number;
  minutes: number;
  title: string;
  taskId?: string | null;
  status?: string;
  startAt: string;
  endAt: string;
}
export interface DayPlanPreview {
  date: string;
  mode: 'full' | 'rest';
  dayStartAt: string;
  maxBlockMinutes: number;
  window: { start: string; end: string; from: number | null };
  energy: EnergyProfile;
  blocks: PlanBlock[];
  fixed: FixedBlock[];
  overflow: { key: string; title: string; minutes: number; kind: string; intensity: 'deep' | 'light'; priority: number; category: TaskCategory; taskId?: string | null; topicId?: string | null; description?: string | null }[];
  freeMinutes: number;
  plannedMinutes: number;
  totalCommitted: number;
  studyBudget: number;
}
export interface DayPlanStatus {
  date: string;
  plannedMinutes: number;
  replans: number;
  appliedAt: string;
  shutdownAt: string | null;
}
export interface ShutdownSummary {
  date: string;
  tomorrow: string;
  focusMinutes: number;
  plannedMinutes: number | null;
  shutdownAt: string | null;
  done: { id: string; title: string }[];
  open: { id: string; title: string; priority: Priority; category: TaskCategory; dueDate: string | null; plannedStart: string | null; estimatedMinutes: number | null; auto: boolean; overdue: boolean }[];
  counts: { topicsCompleted: number; revisionsDone: number; problemsSolved: number; tasksCompleted: number; habitCheckIns: number; questionsAnswered: number; videosWatched: number };
  distractions: { kind: string; count: number }[];
  review: { highlights: string | null; obstacles: string | null; mood: number | null; energy: number | null } | null;
}
export interface TimeAudit {
  range: { from: string; to: string };
  totals: { plannedMinutes: number; actualMinutes: number; adherence: number | null; plannedDays: number; shutdownDays: number; distractions: number };
  days: { date: string; plannedMinutes: number; actualMinutes: number; tasksPlanned: number; tasksDone: number; distractions: number; planned: boolean; shutdown: boolean }[];
  byCategory: { category: string; plannedMinutes: number; actualMinutes: number }[];
  estimateAccuracy: { category: string; tasks: number; estimated: number; actual: number; ratio: number | null }[];
  underestimated: { id: string; title: string; category: string; estimated: number; actual: number; ratio: number }[];
  distractions: { byKind: { kind: string; count: number }[]; byHour: number[] };
  energy: EnergyProfile;
  insights: { tone: 'positive' | 'neutral' | 'warning'; text: string }[];
}

/* ───── CSPDCL plan v2 ───── */
export type MasteryState = 'NOT_STARTED' | 'LEARNING' | 'PRACTICE_PENDING' | 'REVISION_REQUIRED' | 'MASTERED';
export interface PlanTopicView {
  id: string;
  title: string;
  details: string | null;
  status: TopicStatus;
  provenance: string | null;
  officiallyVerified: boolean;
  estimatedMinutes: number | null;
  difficulty: Difficulty | null;
  depth: string | null;
  mastery: MasteryState;
  masteryAccuracy: number | null;
  masteryAnswered: number;
  subject: { id: string; title: string; section: Section | null };
  _count: { questions: number };
  carriedFromDay?: number | null;
}
export interface PlanSession {
  kind: string;
  title: string;
  minutes: number;
  topicId?: string;
  items?: string[];
  mcqTarget?: number;
  note?: string;
}
export interface PlanDayView {
  generalTitles: string[];
  id: string;
  dayNumber: number;
  date: string;
  title: string;
  objective: string | null;
  phase: 'learning' | 'checkpoint' | 'final' | null;
  kind: string;
  checkpoint: number | null;
  status: 'PENDING' | 'DONE' | 'SKIPPED';
  notes: string | null;
  customized: boolean;
  subjectLabel: string | null;
  isToday: boolean;
  topics: PlanTopicView[];
  backlog: PlanTopicView[];
  general: PlanTopicView | null;
  revisionTopicCount: number;
  breakdown: { sessions: PlanSession[]; mcqTarget: number; totalMinutes: number; overflowMinutes: number };
  checkpointTest: { testId: string; attempt: { id: string; status: string; score: number | null; maxScore: number } | null } | null;
}
export interface ExamPlanView {
  restDates: string[];
  masteryThreshold: number;
  roadmapId: string;
  today: string;
  budget: number;
  examDate: string | null;
  planStart: string | null;
  planEnd: string | null;
  examBufferDays: number | null;
  diagnosticDone: boolean;
  missedDays: number;
  structure: { learning: number; checkpoint: number; final: number };
  coverage: { technicalTopics: number; technicalScheduled: number; unscheduled: number };
  mastery: Partial<Record<MasteryState, number>>;
  days: PlanDayView[];
}
export interface RescheduleResult {
  applied: boolean;
  strategy: 'absorb' | 'shift' | 'none';
  absorbed: { dayId: string; dayNumber: number; intoDayId: string; intoDayNumber: number }[];
  shifts: { id: string; from: string; to: string }[];
  missed: number;
  newEndDate: string | null;
}
export interface SubjectPerformance {
  subjectId: string;
  title: string;
  section: Section | null;
  priority: Priority | null;
  topics: number;
  answered: number;
  skipped: number;
  accuracy: number | null;
  netPerQuestion: number | null;
  mastery: Partial<Record<MasteryState, number>>;
  masteredPercent: number;
  trend: { attemptId: string; date: string; type: string; accuracy: number | null }[];
}
import type { DayBreakdown, TutorUnit } from '@levelup/shared';

export interface TutorWorkspace {
  day: { id: string; number: number; date: string; title: string; objective: string; kind: string; status: string; notes: string | null; scheduleHistory: { from?: string; to?: string; intoDay?: number; reason: string; recordedAt: string }[] };
  restToday: boolean;
  days: Pick<TutorWorkspace['day'], 'number' | 'date' | 'title' | 'status'>[];
  lesson: TutorUnit[];
  due: { id: string; title: string; date: string }[];
  pendingReviews: number;
  breakdown: DayBreakdown;
  actualMinutes: number;
  budget: number;
  diagnosticDone: boolean;
  today: string;
  examDate: string | null;
  dayReports: { id: string; mode: string; date: string | null; correct: number; attempted: number; skipped: number; notes: string[]; mistakes: { topicId: string; note: string }[]; observedMinutes: number | null }[];
  analytics: {
    completedDays: number; remainingDays: number; coveredUnits: number; totalUnits: number;
    masteredTopics: number; totalTopics: number; totalMinutes: number; weekStudyDays: number;
    weekAttempted: number; weekCorrect: number; weakTopics: string[];
    diagnosticSkills: { skill: string; attempted: number; correct: number }[];
    diagnosticSubjects: { subject: string; attempted: number; correct: number }[];
    practiced: number; correct: number; backlog: number; mockScores: { id: string; score: number }[]; practiceMockScores: number[];
    subjectCoverage: { subject: string; completed: number; total: number }[];
  };
}

export interface TutorAudit {
  source: string;
  rows: { id: string; subject: string; topic: string; subtopic: string; day: number; minutes: number; provenance: string; status: string }[];
  missing: string[];
  overloads: { day: number; minutes: number; budget: number; excess: number }[];
  budget: number;
}

export interface TutorImportPreview {
  digest: string; completed: string[]; partial: string[]; notes: string[]; mistakes: string[];
  attempted: number; correct: number; net: number; observedMinutes: number | null; saved: boolean;
}

/* ───────────── English & confidence ───────────── */
export interface EnglishQuestion {
  id: string;
  seedKey: string | null;
  category: string;
  framework: 'STAR' | 'PREP' | 'PPF' | 'FREE';
  question: string;
  tips: string | null;
  answer: string | null;
  ready: boolean;
  favorite: boolean;
  archivedAt: string | null;
  _count?: { attempts: number };
  lastScore?: number | null;
  bestScore?: number | null;
  lastPracticedAt?: string | null;
}
export interface SpeakingAttempt {
  id: string;
  questionId: string | null;
  mode: 'practice' | 'mock' | 'free';
  mockId: string | null;
  durationSeconds: number;
  transcript: string;
  words: number;
  wpm: number;
  fillerCount: number;
  fillersPerMinute: number;
  hedgeCount: number;
  rating: { fluency: number; clarity: number; confidence: number; structure: number } | null;
  score: number;
  notes: string | null;
  createdAt: string;
  question?: { id: string; question: string; category: string } | null;
}
export interface EnglishPhrase {
  id: string;
  kind: 'phrase' | 'word' | 'correction';
  text: string;
  meaning: string | null;
  example: string | null;
  intervalIndex: number;
  dueDate: string;
  reviewCount: number;
}
export interface EnglishOverview {
  today: string;
  streak: number;
  practicedToday: boolean;
  todayMinutes: number;
  totals: { attempts: number; minutes: number };
  averages: { score: number | null; scoreBefore: number | null; wpm: number | null; fillersPerMinute: number | null };
  last30: { date: string; minutes: number; attempts: number }[];
  recent: { date: string; score: number; wpm: number; fillersPerMinute: number; confidence: number | null; n: number }[];
  questions: { total: number; ready: number; byCategory: { category: string; total: number; ready: number; practiced: number }[] };
  phrases: { due: number; total: number };
  prompt: Pick<EnglishQuestion, 'id' | 'question' | 'category' | 'framework' | 'tips'> | null;
}

/* ── mission control ── */
export interface ScorePart {
  key: string;
  label: string;
  value: number | null;
  weight: number;
  detail: string;
}
export interface NextAction {
  key: string;
  title: string;
  why: string;
  href: string;
  minutes: number;
  priority: number;
}
export interface Readiness {
  today: string;
  exam: {
    score: number | null;
    parts: ScorePart[];
    estimate: { low: number; mid: number; high: number; basis: string } | null;
    behindDays: number;
    examDate: string | null;
    daysToExam: number | null;
    answered: number;
    subjects: { id: string; title: string; accuracy: number | null; answered: number; masteredPercent: number }[];
  };
  interview: { score: number | null; parts: ScorePart[]; upcoming: { id: string; company: string; role: string; name: string; at: string | null }[] };
  actions: NextAction[];
  counts: { overdueRevisions: number; mistakesDue: number };
}
export interface NowTask {
  id: string;
  title: string;
  plannedStart: string;
  estimatedMinutes: number | null;
  category: string | null;
  topicId: string | null;
  autoKind: string | null;
}
export type NowAnswer =
  | { mode: 'current'; task: NowTask; endsInMinutes: number; next: NowTask | null; missed: number }
  | { mode: 'next'; task: NowTask; startsInMinutes: number; missed: number }
  | { mode: 'suggest'; action: NextAction | null; alternatives: NextAction[]; next: NowTask | null; startsInMinutes: number | null; missed: number; planned: boolean };
export interface AutoBackupStatus {
  enabled: boolean;
  dir: string;
  keep: number;
  files: { name: string; date: string; bytes: number }[];
  lastRunAt: string | null;
  lastError: string | null;
}

/* ── AI Engineering from Scratch course ── */
export interface CourseLesson {
  key:string;
  evidence:import('@levelup/shared').CourseEvidence;
  quizCount:number;
  id: string;
  slug: string | null;
  title: string;
  kind: string;
  minutes: number | null;
  url: string | null;
  status: TopicStatus;
  done: boolean;
  completedAt: string | null;
  hasNotes: boolean;
}
export interface CoursePhase {
  id: string;
  slug: string | null;
  title: string;
  inJobPath: boolean;
  total: number;
  done: number;
  minutesTotal: number;
  minutesDone: number;
  lessons: CourseLesson[];
}
export interface CourseSource {
  site: string;
  repo: string;
  licence: string;
  author: string;
  checkedOn: string;
}
export type CourseView =
  | { installed: false; title: string; source: CourseSource; phases: number; lessons: number }
  | {
      installed: true;
      roadmapId: string;
      title: string;
      source: CourseSource;
      today:string;
      meta: { course: string; autoRevisions: boolean; path: import('@levelup/shared').CoursePath };
      phases: CoursePhase[];
      next: (CourseLesson & { phaseId: string; phaseTitle: string }) | null;
      stats: { total: number; done: number; minutesTotal: number; minutesLeft: number; doneToday: number; doneLast7: number; perDay: number; etaDate: string | null; allDone: number; allTotal: number };
    };
