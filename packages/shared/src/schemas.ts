import { z } from 'zod';
import { isIsoDate, isValidTimeZone } from './dates.js';

/* ───────────── primitives ───────────── */
export const isoDate = z.string().refine(isIsoDate, 'Expected a valid date (YYYY-MM-DD)');
export const isoDateTime = z.string().datetime({ offset: true });
export const uuid = z.string().uuid();
const trimmed = (max: number) => z.string().trim().max(max);
export const title = z.string().trim().min(1, 'Required').max(200);
export const text = (max = 20_000) => trimmed(max);
export const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .url('Must be a valid URL')
  .refine((v) => /^https?:\/\//i.test(v), 'Only http(s) URLs are allowed');
/** Optional URL accepting '' as "clear". */
export const optUrl = z.union([httpUrl, z.literal('')]).nullish().transform((v) => (v ? v : null));
export const optText = (max = 20_000) => z.string().max(max).nullish().transform((v) => (v === undefined ? undefined : v ?? null));
export const optDate = isoDate.nullish();
export const tags = z.array(z.string().trim().min(1).max(40)).max(30).default([]);
export const timezone = z.string().refine(isValidTimeZone, 'Unknown timezone');

/** Query-string boolean: only 'true'/'1' are true (z.coerce.boolean would treat 'false' as true). */
export const queryBool = z.union([z.boolean(), z.enum(['true', 'false', '1', '0'])]).transform((v) => v === true || v === 'true' || v === '1');

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

/* ───────────── enums ───────────── */
export const RoadmapKind = z.enum(['EXAM', 'DSA', 'SYSTEM_DESIGN', 'AI', 'CUSTOM']);
export const RoadmapStatus = z.enum(['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']);
export const TopicStatus = z.enum(['NOT_STARTED', 'LEARNING', 'COMPLETED', 'MASTERED']);
export const Priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
export const Section = z.enum(['TECHNICAL', 'GENERAL']);
export const ReviewStatus = z.enum(['DRAFT', 'REVIEWED', 'REJECTED']);
export const TestType = z.enum(['FULL_MOCK', 'SUBJECT', 'TOPIC', 'CUSTOM', 'DIAGNOSTIC', 'CUMULATIVE']);
export const Difficulty = z.enum(['EASY', 'MEDIUM', 'HARD']);
export const DsaStatus = z.enum(['NOT_STARTED', 'ATTEMPTED', 'SOLVED', 'MASTERED']);
export const DsaAttemptResult = z.enum(['SOLVED', 'PARTIAL', 'FAILED']);
export const JobStatus = z.enum(['SAVED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN']);
export const InterviewOutcome = z.enum(['PENDING', 'PASSED', 'FAILED', 'CANCELLED']);
export const TaskStatus = z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']);
export const TaskCategory = z.enum(['STUDY', 'PRACTICE', 'CAREER', 'PROJECT', 'PERSONAL', 'HEALTH']);
export const GoalStatus = z.enum(['ACTIVE', 'PAUSED', 'COMPLETED', 'ABANDONED']);
export const ProjectStatus = z.enum(['IDEA', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']);
export const MilestoneStatus = z.enum(['OPEN', 'DONE']);
export const HabitCategory = z.enum(['GYM', 'READING', 'CODING', 'LEARNING', 'HEALTH', 'MINDFULNESS', 'OTHER']);
export const HabitLogStatusEnum = z.enum(['DONE', 'SKIPPED', 'REST']);
export const NoteKind = z.enum(['NOTE', 'SNIPPET', 'BOOKMARK']);
export const ReviewRatingEnum = z.enum(['AGAIN', 'HARD', 'GOOD', 'EASY']);
export const PlanDayStatus = z.enum(['PENDING', 'DONE', 'SKIPPED']);
export const SessionKind = z.enum(['FOCUS', 'POMODORO', 'MANUAL']);
export const ResourceType = z.enum(['ARTICLE', 'VIDEO', 'COURSE', 'BOOK', 'DOCS', 'PRACTICE', 'OFFICIAL', 'TOOL', 'OTHER']);

/* ───────────── auth & settings ───────────── */
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});
export const passwordPolicy = z
  .string()
  .min(12, 'At least 12 characters')
  .max(200)
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), 'Use letters and numbers');
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: passwordPolicy });

export const scoreWeightsSchema = z.object({
  task: z.number().min(0).max(100),
  learning: z.number().min(0).max(100),
  practice: z.number().min(0).max(100),
  habits: z.number().min(0).max(100),
  career: z.number().min(0).max(100),
});

export const dashboardWidgetIds = [
  'nextActions',
  'kpis',
  'examCountdown',
  'priorities',
  'revisions',
  'learning',
  'weekly',
  'heatmap',
  'deadlines',
  'jobs',
  'habits',
  'playlists',
  'level',
] as const;
export const DashboardWidget = z.enum(dashboardWidgetIds);

const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');

import { growthSchema } from './growth.js';
export const preferencesSchema = z.object({
  growth: growthSchema.optional(),
  dailyPracticeTarget: z.number().int().min(0).max(1000).default(40),
  careerDailyTarget: z.number().int().min(0).max(50).default(1),
  weeklyStudyHoursTarget: z.number().min(0).max(120).default(24),
  pomodoroFocusMinutes: z.number().int().min(5).max(120).default(25),
  pomodoroBreakMinutes: z.number().int().min(1).max(60).default(5),
  pomodoroLongBreakMinutes: z.number().int().min(1).max(60).default(15),
  notifyRevisions: z.boolean().default(true),
  notifyFollowUps: z.boolean().default(true),
  notifyTasks: z.boolean().default(true),
  browserNotifications: z.boolean().default(false),
  showProductivityScore: z.boolean().default(true),
  dashboardWidgets: z.array(DashboardWidget).default([...dashboardWidgetIds]),
  examDate: isoDate.nullable().default(null),
  examMasteryThreshold: z.number().int().min(60).max(100).default(85),
  examRestDates: z.array(isoDate).max(180).default([]),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]).default(1),
  // Smart daily planner
  dayStartTime: clockTime.default('07:00'),
  dayEndTime: clockTime.default('22:30'),
  planBreakMinutes: z.number().int().min(0).max(60).default(10),
  maxFocusBlockMinutes: z.number().int().min(25).max(180).default(90),
  playlistMinutesPerDay: z.number().int().min(0).max(600).default(60),
  shutdownTime: clockTime.default('21:30'),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const updateSettingsSchema = z
  .object({
    name: trimmed(80).min(1),
    timezone,
    theme: z.enum(['dark', 'light', 'system']),
    dailyMinutes: z.number().int().min(0).max(24 * 60),
    scoreWeights: scoreWeightsSchema,
    preferences: preferencesSchema.partial(),
  })
  .partial();

/* ───────────── learning engine ───────────── */
export const createRoadmapSchema = z.object({
  title,
  description: optText(5000),
  kind: RoadmapKind.default('CUSTOM'),
  startDate: optDate,
  targetDate: optDate,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(),
});
export const updateRoadmapSchema = createRoadmapSchema.partial().extend({ status: RoadmapStatus.optional() });

export const createSubjectSchema = z.object({
  title,
  description: optText(5000),
  order: z.number().int().min(0).max(10_000).optional(),
  priority: Priority.nullish(),
  section: Section.nullish(),
  targetDate: optDate,
});
export const updateSubjectSchema = createSubjectSchema.partial();

export const createTopicSchema = z.object({
  title,
  details: optText(5000),
  notes: optText(100_000),
  order: z.number().int().min(0).max(10_000).optional(),
  parentId: uuid.nullish(),
  targetDate: optDate,
  estimatedMinutes: z.number().int().min(0).max(10_000).nullish(),
  priority: Priority.nullish(),
});
export const updateTopicSchema = createTopicSchema.partial().extend({
  status: TopicStatus.optional(),
  confidence: z.number().int().min(0).max(5).nullish(),
  subjectId: uuid.optional(),
  prerequisiteIds: z.array(uuid).max(50).optional(),
});
export const reorderSchema = z.object({ ids: z.array(uuid).min(1).max(500) });

export const rebaseSchema = z.object({ startDate: isoDate, apply: z.boolean().default(false) });
export const updatePlanDaySchema = z.object({
  status: PlanDayStatus.optional(),
  title: title.optional(),
  date: isoDate.optional(),
  notes: optText(5000),
});

export const createResourceSchema = z.object({
  title,
  url: optUrl,
  type: ResourceType.default('OTHER'),
  category: trimmed(60).nullish(),
  topicId: uuid.nullish(),
  roadmapId: uuid.nullish(),
  notes: optText(5000),
  tags,
});
export const updateResourceSchema = createResourceSchema.partial().extend({ completed: z.boolean().optional() });

export const completeRevisionSchema = z.object({ rating: ReviewRatingEnum });

/* ───────────── sessions ───────────── */
export const startSessionSchema = z.object({
  kind: SessionKind.exclude(['MANUAL']).default('FOCUS'),
  topicId: uuid.nullish(),
  taskId: uuid.nullish(),
  dsaProblemId: uuid.nullish(),
  category: TaskCategory.default('STUDY'),
  plannedMinutes: z.number().int().min(1).max(600).nullish(),
  label: trimmed(200).nullish(),
});
export const manualSessionSchema = z.object({
  startedAt: isoDateTime,
  minutes: z.number().int().min(1).max(16 * 60),
  topicId: uuid.nullish(),
  taskId: uuid.nullish(),
  dsaProblemId: uuid.nullish(),
  category: TaskCategory.default('STUDY'),
  label: trimmed(200).nullish(),
  notes: optText(2000),
});
export const finishSessionSchema = z.object({ notes: optText(2000) });

/* ───────────── assessments ───────────── */
export const questionOptionInput = z.object({ text: z.string().trim().min(1).max(2000), isCorrect: z.boolean() });
export const createQuestionSchema = z
  .object({
    section: Section,
    stem: z.string().trim().min(3).max(5000),
    explanation: optText(10_000),
    sourceLabel: trimmed(200).default('Manual entry'),
    reviewStatus: ReviewStatus.default('DRAFT'),
    difficulty: Difficulty.nullish(),
    topicId: uuid.nullish(),
    subjectId: uuid.nullish(),
    options: z.array(questionOptionInput).min(2).max(6),
  })
  .refine((q) => q.options.filter((o) => o.isCorrect).length === 1, {
    message: 'Exactly one option must be correct',
    path: ['options'],
  });
export const updateQuestionSchema = z
  .object({
    section: Section,
    stem: z.string().trim().min(3).max(5000),
    explanation: optText(10_000),
    sourceLabel: trimmed(200),
    reviewStatus: ReviewStatus,
    difficulty: Difficulty.nullish(),
    topicId: uuid.nullish(),
    subjectId: uuid.nullish(),
    options: z
      .array(questionOptionInput)
      .min(2)
      .max(6)
      .refine((o) => o.filter((x) => x.isCorrect).length === 1, 'Exactly one option must be correct'),
  })
  .partial();
export const bulkReviewSchema = z.object({ ids: z.array(uuid).min(1).max(500), reviewStatus: ReviewStatus });

export const importQuestionItem = z.object({
  key: trimmed(120).optional(),
  section: Section,
  stem: z.string().trim().min(3).max(5000),
  options: z.array(z.string().trim().min(1).max(2000)).min(2).max(6),
  correctIndex: z.number().int().min(0).max(5),
  explanation: optText(10_000),
  sourceLabel: trimmed(200).default('Imported'),
  reviewStatus: ReviewStatus.default('DRAFT'),
  difficulty: Difficulty.nullish(),
  topicKey: trimmed(120).nullish(),
  subjectKey: trimmed(120).nullish(),
});
export const importQuestionsSchema = z.object({
  preview: z.boolean().default(true),
  payload: z.object({
    schemaVersion: z.literal(1),
    questions: z
      .array(importQuestionItem)
      .min(1)
      .max(2000)
      .superRefine((qs, ctx) => {
        qs.forEach((q, i) => {
          if (q.correctIndex >= q.options.length)
            ctx.addIssue({ code: 'custom', path: [i, 'correctIndex'], message: 'correctIndex out of range' });
        });
      }),
  }),
});

export const createTestSchema = z.object({
  type: TestType,
  title: title.optional(),
  subjectIds: z.array(uuid).max(50).default([]),
  topicIds: z.array(uuid).max(200).default([]),
  section: Section.nullish(),
  count: z.number().int().min(1).max(200).default(20),
  durationMinutes: z.number().int().min(1).max(300).default(30),
  includeDrafts: z.boolean().default(false),
  prioritiseWeak: z.boolean().default(false),
});
export const saveAnswerSchema = z.object({
  selectedOptionKey: z.string().max(4).nullable(),
  flagged: z.boolean().optional(),
});
export const updateMistakeSchema = z.object({ note: optText(5000), resolved: z.boolean().optional() });
export const createMistakeSchema = z.object({
  title,
  note: optText(5000),
  topicId: uuid.nullish(),
  dsaProblemId: uuid.nullish(),
  correctAnswer: optText(5000),
});

/* ───────────── checklists ───────────── */
export const createChecklistItemSchema = z.object({ title, details: optText(5000), order: z.number().int().optional() });
export const updateChecklistItemSchema = createChecklistItemSchema.partial().extend({ done: z.boolean().optional() });
export const createChecklistSchema = z.object({ scope: trimmed(60).min(1), title });

/* ───────────── DSA ───────────── */
export const createDsaProblemSchema = z.object({
  title,
  url: optUrl,
  platform: trimmed(60).nullish(),
  difficulty: Difficulty,
  patterns: tags,
  links: z.array(z.string().trim().url().max(2000).refine((u) => /^https?:\/\//i.test(u), 'Only http(s) links')).max(10).optional(),
  topicId: uuid.nullish(),
  status: DsaStatus.default('NOT_STARTED'),
  intuition: optText(20_000),
  bruteForce: optText(20_000),
  optimal: optText(20_000),
  code: optText(50_000),
  language: trimmed(30).nullish(),
  timeComplexity: trimmed(100).nullish(),
  spaceComplexity: trimmed(100).nullish(),
  mistakes: optText(10_000),
  notes: optText(20_000),
});
export const updateDsaProblemSchema = createDsaProblemSchema.partial();
export const createDsaAttemptSchema = z.object({
  result: DsaAttemptResult,
  durationMinutes: z.number().int().min(0).max(600).nullish(),
  usedHint: z.boolean().default(false),
  notes: optText(5000),
});

/* ───────────── jobs ───────────── */
export const createJobSchema = z.object({
  company: trimmed(200).min(1),
  role: trimmed(200).min(1),
  location: trimmed(200).nullish(),
  workMode: z.enum(['ONSITE', 'HYBRID', 'REMOTE']).nullish(),
  url: optUrl,
  description: optText(50_000),
  salaryText: trimmed(200).nullish(),
  salaryMin: z.number().min(0).nullish(),
  salaryMax: z.number().min(0).nullish(),
  status: JobStatus.default('SAVED'),
  appliedDate: optDate,
  followUpDate: optDate,
  resumeRef: trimmed(200).nullish(),
  source: trimmed(100).nullish(),
  recruiterName: trimmed(200).nullish(),
  recruiterEmail: z.union([z.string().trim().email().max(200), z.literal('')]).nullish(),
  recruiterPhone: trimmed(40).nullish(),
  rejectionReason: optText(5000),
  offerAmount: trimmed(200).nullish(),
  offerDeadline: optDate,
  offerDecision: z.enum(['PENDING', 'ACCEPTED', 'DECLINED', 'NEGOTIATING']).nullish(),
  priority: Priority.nullish(),
  notes: optText(20_000),
  tags,
});
export const updateJobSchema = createJobSchema.partial();
export const jobStatusSchema = z.object({ status: JobStatus, note: optText(2000) });
export const createInterviewSchema = z.object({
  name: title,
  type: trimmed(60).nullish(),
  scheduledAt: isoDateTime.nullish(),
  outcome: InterviewOutcome.default('PENDING'),
  interviewer: trimmed(200).nullish(),
  feedback: optText(10_000),
  notes: optText(10_000),
});
export const updateInterviewSchema = createInterviewSchema.partial();
export const jobQuerySchema = z.object({
  q: trimmed(200).optional(),
  status: JobStatus.optional(),
  sort: z.enum(['updatedAt', 'appliedDate', 'company', 'followUpDate', 'createdAt']).default('updatedAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  includeArchived: queryBool.default(false),
});

/* ───────────── productivity ───────────── */
export const createTaskSchema = z.object({
  title,
  description: optText(20_000),
  status: TaskStatus.default('TODO'),
  priority: Priority.default('MEDIUM'),
  category: TaskCategory.default('PERSONAL'),
  dueDate: optDate,
  plannedStart: isoDateTime.nullish(),
  estimatedMinutes: z.number().int().min(0).max(24 * 60).nullish(),
  topicId: uuid.nullish(),
  projectId: uuid.nullish(),
  jobId: uuid.nullish(),
  goalId: uuid.nullish(),
  tags,
});
export const updateTaskSchema = createTaskSchema.partial().extend({ order: z.number().int().optional() });
export const taskQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  status: TaskStatus.optional(),
  projectId: uuid.optional(),
  goalId: uuid.optional(),
  inbox: queryBool.optional(),
  q: trimmed(200).optional(),
  includeDone: queryBool.default(true),
});

export const recurrenceRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('DAILY') }),
  z.object({ type: z.literal('WEEKDAYS') }),
  z.object({ type: z.literal('WEEKLY'), weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7) }),
  z.object({ type: z.literal('MONTHLY'), dayOfMonth: z.number().int().min(1).max(31) }),
  z.object({ type: z.literal('INTERVAL'), everyDays: z.number().int().min(1).max(365) }),
]);
export const createRecurringSchema = z.object({
  title,
  priority: Priority.default('MEDIUM'),
  category: TaskCategory.default('PERSONAL'),
  estimatedMinutes: z.number().int().min(0).max(24 * 60).nullish(),
  plannedTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullish(),
  rule: recurrenceRuleSchema,
  startDate: isoDate,
  endDate: optDate,
  active: z.boolean().default(true),
  topicId: uuid.nullish(),
});
export const updateRecurringSchema = createRecurringSchema.partial();

export const createGoalSchema = z.object({
  title,
  description: optText(10_000),
  targetDate: optDate,
  status: GoalStatus.default('ACTIVE'),
  metricLabel: trimmed(80).nullish(),
  targetValue: z.number().min(0).nullish(),
  currentValue: z.number().min(0).nullish(),
  roadmapId: uuid.nullish(),
  horizon: z.enum(['WEEK', 'MONTH', 'QUARTER', 'YEAR', 'LIFE']).default('QUARTER'),
});
export const updateGoalSchema = createGoalSchema.partial();

export const createProjectSchema = z.object({
  title,
  description: optText(10_000),
  status: ProjectStatus.default('ACTIVE'),
  repoUrl: optUrl,
  deploymentUrl: optUrl,
  notes: optText(100_000),
  startDate: optDate,
  targetDate: optDate,
  techStack: tags,
});
export const updateProjectSchema = createProjectSchema.partial();
export const createMilestoneSchema = z.object({ title, dueDate: optDate, description: optText(5000) });
export const updateMilestoneSchema = createMilestoneSchema.partial().extend({ status: MilestoneStatus.optional() });

export const createHabitSchema = z.object({
  title,
  description: optText(2000),
  category: HabitCategory.default('OTHER'),
  scheduledWeekdays: z.array(z.number().int().min(0).max(6)).max(7).default([0, 1, 2, 3, 4, 5, 6]),
  targetValue: z.number().min(0).max(100_000).nullish(),
  unit: trimmed(30).nullish(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(),
});
export const updateHabitSchema = createHabitSchema.partial().extend({ active: z.boolean().optional() });
export const habitLogSchema = z.object({
  date: isoDate,
  status: HabitLogStatusEnum.nullable(),
  value: z.number().min(0).max(100_000).nullish(),
  note: optText(1000),
});

export const createNoteSchema = z.object({
  title,
  markdown: optText(200_000),
  kind: NoteKind.default('NOTE'),
  language: trimmed(30).nullish(),
  url: optUrl,
  category: trimmed(60).nullish(),
  tags,
  topicId: uuid.nullish(),
  projectId: uuid.nullish(),
  dsaProblemId: uuid.nullish(),
  pinned: z.boolean().default(false),
});
export const updateNoteSchema = createNoteSchema.partial();

export const dailyReviewSchema = z.object({
  mood: z.number().int().min(1).max(5).nullish(),
  energy: z.number().int().min(1).max(5).nullish(),
  highlights: optText(10_000),
  obstacles: optText(10_000),
  nextSteps: optText(10_000),
  gratitude: optText(5000),
  journal: optText(50_000),
});
export const weeklyReviewSchema = z.object({
  rating: z.number().int().min(1).max(5).nullish(),
  wins: optText(10_000),
  challenges: optText(10_000),
  lessons: optText(10_000),
  nextWeekFocus: optText(10_000),
});

/* ───────────── analytics / search / ai ───────────── */
export const rangeQuerySchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((r) => r.from <= r.to, 'from must be before to');
export const searchQuerySchema = z.object({ q: z.string().trim().min(1).max(200) });

export const AiFeature = z.enum(['study_plan', 'quiz', 'explain', 'interview', 'weakness', 'weekly_summary', 'prioritize']);
export const aiRequestSchema = z.object({
  feature: AiFeature,
  input: z.string().trim().max(4000).default(''),
  includeContext: z.boolean().default(true),
  topicId: uuid.nullish(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
