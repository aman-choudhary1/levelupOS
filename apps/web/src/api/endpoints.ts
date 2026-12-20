import { api } from './base';
import type { DsaSheetImportResult } from '@levelup/shared';
import type {
  CourseView,
  AutoBackupStatus,
  NowAnswer,
  Readiness,
  AttemptResults,
  AttemptView,
  Checklist,
  Dashboard,
  DsaProblem,
  EnglishOverview,
  EnglishPhrase,
  EnglishQuestion,
  SpeakingAttempt,
  Goal,
  Habit,
  Job,
  Mistake,
  Note,
  Notification,
  Playlist,
  PlaylistVideo,
  DayPlanPreview,
  DayPlanStatus,
  EnergyProfile,
  ShutdownSummary,
  TimeAudit,
  ExamPlanView,
  RescheduleResult,
  SubjectPerformance,
  PlanDay,
  Project,
  Question,
  Recurring,
  Resource,
  Revision,
  RoadmapDetail,
  RoadmapSummary,
  Score,
  SettingsData,
  StudySession,
  Task,
  TestSummary,
  Topic,
  User,
} from './types';
import type { TutorOptions, TutorReport } from '@levelup/shared';
import type { TutorAudit, TutorImportPreview, TutorWorkspace } from './types';

type Id = { id: string };
type Body = Record<string, unknown>;
const LIVE = ['Dashboard', 'Analytics', 'Notification'] as const;
const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && p.set(k, String(v)));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const endpoints = api.injectEndpoints({
  endpoints: (b) => ({
    /* auth */
    authStatus: b.query<{ ownerConfigured: boolean; autoLogin: boolean }, void>({ query: () => '/auth/status' }),
    me: b.query<{ user: User; csrfToken: string }, void>({ query: () => '/auth/me', providesTags: ['Me'] }),
    login: b.mutation<{ user: User; csrfToken: string }, { email: string; password: string }>({
      query: (body) => ({ url: '/auth/login', method: 'POST', body }),
      invalidatesTags: ['Me'],
    }),
    autoLogin: b.mutation<{ user: User; csrfToken: string }, void>({ query: () => ({ url: '/auth/auto-login', method: 'POST' }) }),
    logout: b.mutation<unknown, void>({ query: () => ({ url: '/auth/logout', method: 'POST' }) }),
    logoutAll: b.mutation<unknown, void>({ query: () => ({ url: '/auth/logout-all', method: 'POST' }) }),
    changePassword: b.mutation<unknown, { currentPassword: string; newPassword: string }>({
      query: (body) => ({ url: '/auth/password', method: 'POST', body }),
    }),
    sessions: b.query<{ id: string; createdAt: string; lastSeenAt: string; current: boolean }[], void>({ query: () => '/auth/sessions', providesTags: ['Me'] }),

    /* settings */
    settings: b.query<SettingsData, void>({ query: () => '/settings', providesTags: ['Settings'] }),
    updateSettings: b.mutation<SettingsData, Body>({
      query: (body) => ({ url: '/settings', method: 'PATCH', body }),
      invalidatesTags: ['Settings', 'Me', ...LIVE],
    }),

    /* dashboard */
    dashboard: b.query<Dashboard, void>({ query: () => '/dashboard', providesTags: ['Dashboard'] }),
    notifications: b.query<Notification[], void>({ query: () => '/notifications', providesTags: ['Notification'] }),
    search: b.query<Record<string, Array<Record<string, unknown>>>, string>({ query: (q) => `/search${qs({ q })}` }),

    /* roadmaps */
    roadmaps: b.query<RoadmapSummary[], { kind?: string; includeArchived?: boolean } | void>({
      query: (a) => `/roadmaps${qs({ kind: a?.kind, includeArchived: a?.includeArchived })}`,
      providesTags: ['Roadmap'],
    }),
    roadmap: b.query<RoadmapDetail, { id: string; includeArchived?: boolean }>({
      query: ({ id, includeArchived }) => `/roadmaps/${id}${qs({ includeArchived })}`,
      providesTags: ['Roadmap', 'Topic'],
    }),
    createRoadmap: b.mutation<RoadmapSummary, Body>({ query: (body) => ({ url: '/roadmaps', method: 'POST', body }), invalidatesTags: ['Roadmap', ...LIVE] }),
    updateRoadmap: b.mutation<RoadmapSummary, Id & Body>({
      query: ({ id, ...body }) => ({ url: `/roadmaps/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Roadmap', 'Exam', ...LIVE],
    }),
    deleteRoadmap: b.mutation<unknown, Id & { hard?: boolean }>({
      query: ({ id, hard }) => ({ url: `/roadmaps/${id}${qs({ hard })}`, method: 'DELETE' }),
      invalidatesTags: ['Roadmap', ...LIVE],
    }),
    createSubject: b.mutation<unknown, { roadmapId: string } & Body>({
      query: ({ roadmapId, ...body }) => ({ url: `/roadmaps/${roadmapId}/subjects`, method: 'POST', body }),
      invalidatesTags: ['Roadmap', 'Exam'],
    }),
    updateSubject: b.mutation<unknown, Id & Body>({ query: ({ id, ...body }) => ({ url: `/subjects/${id}`, method: 'PATCH', body }), invalidatesTags: ['Roadmap', 'Exam', ...LIVE] }),
    deleteSubject: b.mutation<unknown, Id & { hard?: boolean }>({
      query: ({ id, hard }) => ({ url: `/subjects/${id}${qs({ hard })}`, method: 'DELETE' }),
      invalidatesTags: ['Roadmap', 'Exam', ...LIVE],
    }),
    reorderSubjects: b.mutation<unknown, { roadmapId: string; ids: string[] }>({
      query: ({ roadmapId, ids }) => ({ url: `/roadmaps/${roadmapId}/subjects/reorder`, method: 'POST', body: { ids } }),
      invalidatesTags: ['Roadmap'],
    }),
    createTopic: b.mutation<Topic, { subjectId: string } & Body>({
      query: ({ subjectId, ...body }) => ({ url: `/subjects/${subjectId}/topics`, method: 'POST', body }),
      invalidatesTags: ['Roadmap', 'Exam', ...LIVE],
    }),
    reorderTopics: b.mutation<unknown, { subjectId: string; ids: string[] }>({
      query: ({ subjectId, ids }) => ({ url: `/subjects/${subjectId}/topics/reorder`, method: 'POST', body: { ids } }),
      invalidatesTags: ['Roadmap'],
    }),
    topic: b.query<Topic & Record<string, unknown>, string>({ query: (id) => `/topics/${id}`, providesTags: ['Topic'] }),
    updateTopic: b.mutation<Topic, Id & Body>({
      query: ({ id, ...body }) => ({ url: `/topics/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Roadmap', 'Topic', 'Revision', 'Exam', 'Plan', ...LIVE],
    }),
    deleteTopic: b.mutation<unknown, Id & { hard?: boolean }>({
      query: ({ id, hard }) => ({ url: `/topics/${id}${qs({ hard })}`, method: 'DELETE' }),
      invalidatesTags: ['Roadmap', 'Topic', 'Exam', ...LIVE],
    }),
    plan: b.query<PlanDay[], string>({ query: (id) => `/roadmaps/${id}/plan`, providesTags: ['Plan'] }),
    updatePlanDay: b.mutation<PlanDay, Id & Body>({
      query: ({ id, ...body }) => ({ url: `/plan-days/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Plan', 'Exam', ...LIVE],
    }),
    createPlanDay: b.mutation<PlanDay, { roadmapId: string } & Body>({
      query: ({ roadmapId, ...body }) => ({ url: `/roadmaps/${roadmapId}/plan-days`, method: 'POST', body }),
      invalidatesTags: ['Plan', 'Exam'],
    }),
    deletePlanDay: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/plan-days/${id}`, method: 'DELETE' }), invalidatesTags: ['Plan', 'Exam'] }),
    rebase: b.mutation<{ applied: boolean; changes: { id: string; from: string; to: string }[]; newEndDate: string | null }, { id: string; startDate: string; apply: boolean }>({
      query: ({ id, ...body }) => ({ url: `/roadmaps/${id}/rebase`, method: 'POST', body }),
      invalidatesTags: (_r, _e, a) => (a.apply ? ['Plan', 'Exam', 'Roadmap', ...LIVE] : []),
    }),

    /* resources */
    resources: b.query<Resource[], { topicId?: string; roadmapId?: string; category?: string; q?: string } | void>({
      query: (a) => `/resources${qs({ ...(a ?? {}) })}`,
      providesTags: ['Resource'],
    }),
    createResource: b.mutation<Resource, Body>({ query: (body) => ({ url: '/resources', method: 'POST', body }), invalidatesTags: ['Resource', 'Topic', 'Roadmap'] }),
    updateResource: b.mutation<Resource, Id & Body>({ query: ({ id, ...body }) => ({ url: `/resources/${id}`, method: 'PATCH', body }), invalidatesTags: ['Resource', 'Topic'] }),
    deleteResource: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/resources/${id}`, method: 'DELETE' }), invalidatesTags: ['Resource', 'Topic', 'Roadmap'] }),

    /* revisions */
    revisions: b.query<Revision[], { dueBefore?: string; status?: 'open' | 'done' } | void>({
      query: (a) => `/revisions${qs({ ...(a ?? {}) })}`,
      providesTags: ['Revision'],
    }),
    completeRevision: b.mutation<unknown, Id & { rating: string }>({
      query: ({ id, rating }) => ({ url: `/revisions/${id}/complete`, method: 'POST', body: { rating } }),
      invalidatesTags: ['Revision', 'Topic', 'Dsa', ...LIVE],
    }),
    snoozeRevision: b.mutation<unknown, Id & { days: number }>({
      query: ({ id, days }) => ({ url: `/revisions/${id}/snooze`, method: 'POST', body: { days } }),
      invalidatesTags: ['Revision', ...LIVE],
    }),

    /* study sessions */
    activeSession: b.query<StudySession | null, void>({ query: () => '/study-sessions/active', providesTags: ['Session'] }),
    sessionsInRange: b.query<StudySession[], { from: string; to: string }>({ query: (a) => `/study-sessions${qs(a)}`, providesTags: ['Session'] }),
    startSession: b.mutation<StudySession, Body>({ query: (body) => ({ url: '/study-sessions/start', method: 'POST', body }), invalidatesTags: ['Session', 'Topic', 'Roadmap', ...LIVE] }),
    pauseSession: b.mutation<StudySession, string>({ query: (id) => ({ url: `/study-sessions/${id}/pause`, method: 'POST' }), invalidatesTags: ['Session'] }),
    resumeSession: b.mutation<StudySession, string>({ query: (id) => ({ url: `/study-sessions/${id}/resume`, method: 'POST' }), invalidatesTags: ['Session'] }),
    finishSession: b.mutation<StudySession, { id: string; notes?: string }>({
      query: ({ id, notes }) => ({ url: `/study-sessions/${id}/finish`, method: 'POST', body: { notes } }),
      invalidatesTags: ['Session', 'Roadmap', 'Topic', ...LIVE],
    }),
    manualSession: b.mutation<StudySession, Body>({ query: (body) => ({ url: '/study-sessions/manual', method: 'POST', body }), invalidatesTags: ['Session', 'Roadmap', 'Topic', ...LIVE] }),
    deleteSession: b.mutation<unknown, string>({ query: (id) => ({ url: `/study-sessions/${id}`, method: 'DELETE' }), invalidatesTags: ['Session', 'Roadmap', ...LIVE] }),

    /* exam & assessments */
    examOverview: b.query<Record<string, unknown> | null, void>({ query: () => '/exam/overview', providesTags: ['Exam'] }),
    questions: b.query<{ items: Question[]; meta: { page: number; pageSize: number; total: number } }, Record<string, string | number | undefined>>({
      query: (a) => `/questions${qs(a)}`,
      providesTags: ['Question'],
    }),
    questionStats: b.query<{ technical: Record<string, number>; general: Record<string, number>; fullMockReady: boolean; fullMockRequirement: { technical: number; general: number } }, void>({
      query: () => '/questions/stats',
      providesTags: ['Question'],
    }),
    createQuestion: b.mutation<Question, Body>({ query: (body) => ({ url: '/questions', method: 'POST', body }), invalidatesTags: ['Question'] }),
    updateQuestion: b.mutation<Question, Id & Body>({ query: ({ id, ...body }) => ({ url: `/questions/${id}`, method: 'PATCH', body }), invalidatesTags: ['Question'] }),
    deleteQuestion: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/questions/${id}`, method: 'DELETE' }), invalidatesTags: ['Question'] }),
    bulkReview: b.mutation<{ updated: number }, { ids: string[]; reviewStatus: string }>({
      query: (body) => ({ url: '/questions/bulk-review', method: 'POST', body }),
      invalidatesTags: ['Question'],
    }),
    importQuestions: b.mutation<Record<string, unknown>, { preview: boolean; payload: unknown }>({
      query: (body) => ({ url: '/questions/import', method: 'POST', body }),
      invalidatesTags: (_r, _e, a) => (a.preview ? [] : ['Question']),
    }),
    tests: b.query<TestSummary[], void>({ query: () => '/tests', providesTags: ['Test'] }),
    createTest: b.mutation<TestSummary, Body>({ query: (body) => ({ url: '/tests', method: 'POST', body }), invalidatesTags: ['Test'] }),
    deleteTest: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/tests/${id}`, method: 'DELETE' }), invalidatesTags: ['Test'] }),
    startAttempt: b.mutation<{ id: string; resumed: boolean }, string>({ query: (testId) => ({ url: `/tests/${testId}/attempts`, method: 'POST' }), invalidatesTags: ['Test', 'Attempt'] }),
    attempts: b.query<Array<Record<string, unknown>>, void>({ query: () => '/attempts', providesTags: ['Attempt'] }),
    attempt: b.query<AttemptView, string>({ query: (id) => `/attempts/${id}`, providesTags: ['Attempt'] }),
    saveAnswer: b.mutation<unknown, { id: string; key: string; selectedOptionKey: string | null; flagged?: boolean }>({
      query: ({ id, key, ...body }) => ({ url: `/attempts/${id}/answers/${key}`, method: 'PUT', body }),
    }),
    submitAttempt: b.mutation<{ id: string; score: number }, string>({
      query: (id) => ({ url: `/attempts/${id}/submit`, method: 'POST' }),
      invalidatesTags: ['Attempt', 'Test', 'Mistake', 'Exam', 'Plan', 'Topic', 'Roadmap', ...LIVE],
    }),
    attemptResults: b.query<AttemptResults, string>({ query: (id) => `/attempts/${id}/results`, providesTags: ['Attempt'] }),
    mistakes: b.query<Mistake[], { status?: string; source?: string } | void>({ query: (a) => `/mistakes${qs({ ...(a ?? {}) })}`, providesTags: ['Mistake'] }),
    createMistake: b.mutation<Mistake, Body>({ query: (body) => ({ url: '/mistakes', method: 'POST', body }), invalidatesTags: ['Mistake'] }),
    updateMistake: b.mutation<Mistake, Id & Body>({ query: ({ id, ...body }) => ({ url: `/mistakes/${id}`, method: 'PATCH', body }), invalidatesTags: ['Mistake'] }),
    deleteMistake: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/mistakes/${id}`, method: 'DELETE' }), invalidatesTags: ['Mistake'] }),
    weakTopics: b.query<Array<{ key: string; topicId: string | null; title: string; subjectTitle: string | null; section: string; correct: number; wrong: number; skipped: number; answered: number; accuracy: number | null; weak: boolean }>, void>({
      query: () => '/exam/weak-topics',
      providesTags: ['Attempt'],
    }),
    checklists: b.query<Checklist[], string | void>({ query: (scope) => `/checklists${qs({ scope: scope ?? undefined })}`, providesTags: ['Checklist'] }),
    createChecklist: b.mutation<Checklist, Body>({ query: (body) => ({ url: '/checklists', method: 'POST', body }), invalidatesTags: ['Checklist'] }),
    deleteChecklist: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/checklists/${id}`, method: 'DELETE' }), invalidatesTags: ['Checklist'] }),
    createChecklistItem: b.mutation<unknown, { checklistId: string } & Body>({
      query: ({ checklistId, ...body }) => ({ url: `/checklists/${checklistId}/items`, method: 'POST', body }),
      invalidatesTags: ['Checklist'],
    }),
    updateChecklistItem: b.mutation<unknown, Id & Body>({ query: ({ id, ...body }) => ({ url: `/checklist-items/${id}`, method: 'PATCH', body }), invalidatesTags: ['Checklist'] }),
    deleteChecklistItem: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/checklist-items/${id}`, method: 'DELETE' }), invalidatesTags: ['Checklist'] }),

    /* DSA */
    dsaProblems: b.query<DsaProblem[], Record<string, string | undefined> | void>({ query: (a) => `/dsa-problems${qs({ ...(a ?? {}) })}`, providesTags: ['Dsa'] }),
    dsaStats: b.query<Record<string, unknown>, void>({ query: () => '/dsa-problems/stats', providesTags: ['Dsa'] }),
    dsaProblem: b.query<DsaProblem, string>({ query: (id) => `/dsa-problems/${id}`, providesTags: ['Dsa'] }),
    createDsaProblem: b.mutation<DsaProblem, Body>({ query: (body) => ({ url: '/dsa-problems', method: 'POST', body }), invalidatesTags: ['Dsa', ...LIVE] }),
    updateDsaProblem: b.mutation<DsaProblem, Id & Body>({
      query: ({ id, ...body }) => ({ url: `/dsa-problems/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Dsa', 'Revision', ...LIVE],
    }),
    aiReading: b.query<import('@levelup/shared').Reading,string>({query:id=>'/courses/ai-from-scratch/lesson/'+id}),
    launchAiProject: b.mutation<{id:string},{id:string;title:string;brief:string}>({query:({id,...body})=>({url:'/courses/ai-from-scratch/project/'+id,method:'POST',body}),invalidatesTags:['Project','Course','Note']}),
    aiCourse: b.query<CourseView, void>({ query: () => '/courses/ai-from-scratch', providesTags: ['Course', 'Topic','Note'] }),
    installAiCourse: b.mutation<{ added: number; roadmapId: string }, void>({ query: () => ({ url: '/courses/ai-from-scratch/install', method: 'POST' }), invalidatesTags: ['Course', 'Roadmap', 'Insights'] }),
    updateAiCourseSettings: b.mutation<unknown, { autoRevisions?: boolean; path?: import('@levelup/shared').CoursePath }>({ query: (body) => ({ url: '/courses/ai-from-scratch/settings', method: 'PATCH', body }), invalidatesTags: ['Course', 'Insights'] }),
    readiness: b.query<Readiness, void>({ query: () => '/readiness', providesTags: ['Insights', 'Task', 'Revision', 'Mistake', 'English', 'Dsa', 'Exam', 'Plan', 'Job'] }),
    now: b.query<NowAnswer, void>({ query: () => '/now', providesTags: ['Insights', 'Task', 'DayPlan', 'Revision', 'Mistake'] }),
    mistakeReview: b.query<{ total: number; items: Mistake[] }, { scope: 'due' | 'all' }>({ query: ({ scope }) => `/mistakes/review?scope=${scope}`, providesTags: ['Mistake'] }),
    reviewMistake: b.mutation<Mistake, { id: string; grade: 'again' | 'good' | 'easy' }>({ query: ({ id, grade }) => ({ url: `/mistakes/${id}/review`, method: 'POST', body: { grade } }), invalidatesTags: ['Mistake', 'Insights'] }),
    autoBackup: b.query<AutoBackupStatus, void>({ query: () => '/backup/auto', providesTags: ['Insights'] }),
    runAutoBackup: b.mutation<AutoBackupStatus & { written: number }, void>({ query: () => ({ url: '/backup/auto/run', method: 'POST' }), invalidatesTags: ['Insights'] }),
    englishOverview: b.query<EnglishOverview, void>({ query: () => '/english/overview', providesTags: ['English'] }),
    englishQuestions: b.query<EnglishQuestion[], { category?: string } | void>({ query: (a) => `/english/questions${qs({ ...(a ?? {}) })}`, providesTags: ['English'] }),
    createEnglishQuestion: b.mutation<EnglishQuestion, Body>({ query: (body) => ({ url: '/english/questions', method: 'POST', body }), invalidatesTags: ['English'] }),
    updateEnglishQuestion: b.mutation<EnglishQuestion, Id & Body>({ query: ({ id, ...body }) => ({ url: `/english/questions/${id}`, method: 'PATCH', body }), invalidatesTags: ['English'] }),
    englishMock: b.query<{ mockId: string; questions: Pick<EnglishQuestion, 'id' | 'question' | 'category' | 'framework' | 'tips'>[] }, { count: number; focus?: string; nonce: number }>({
      query: ({ count, focus }) => `/english/mock${qs({ count: String(count), focus })}`,
      keepUnusedDataFor: 0,
    }),
    speakingAttempts: b.query<SpeakingAttempt[], { questionId?: string; mockId?: string; limit?: number } | void>({
      query: (a) => `/english/attempts${qs({ questionId: a?.questionId, mockId: a?.mockId, limit: a?.limit ? String(a.limit) : undefined })}`,
      providesTags: ['English'],
    }),
    saveSpeakingAttempt: b.mutation<SpeakingAttempt, Body>({ query: (body) => ({ url: '/english/attempts', method: 'POST', body }), invalidatesTags: ['English', 'DayPlan', ...LIVE] }),
    deleteSpeakingAttempt: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/english/attempts/${id}`, method: 'DELETE' }), invalidatesTags: ['English'] }),
    englishPhrases: b.query<EnglishPhrase[], { scope: 'due' | 'all' }>({ query: ({ scope }) => `/english/phrases?scope=${scope}`, providesTags: ['English'] }),
    createPhrase: b.mutation<EnglishPhrase, Body>({ query: (body) => ({ url: '/english/phrases', method: 'POST', body }), invalidatesTags: ['English'] }),
    updatePhrase: b.mutation<EnglishPhrase, Id & Body>({ query: ({ id, ...body }) => ({ url: `/english/phrases/${id}`, method: 'PATCH', body }), invalidatesTags: ['English'] }),
    reviewPhrase: b.mutation<EnglishPhrase, Id & { grade: 'again' | 'good' | 'easy' }>({ query: ({ id, ...body }) => ({ url: `/english/phrases/${id}/review`, method: 'POST', body }), invalidatesTags: ['English'] }),
    englishFeedback: b.mutation<{ preview: boolean; configured?: boolean; system?: string; user?: string; characters?: number; text?: string }, Body>({
      query: (body) => ({ url: '/english/feedback', method: 'POST', body }),
    }),
    importDsaSheet: b.mutation<DsaSheetImportResult, Body>({
      query: (body) => ({ url: '/dsa-problems/import', method: 'POST', body }),
      invalidatesTags: (_r, _e, a) => ((a as { apply?: boolean }).apply ? ['Dsa', 'Revision', ...LIVE] : []),
    }),
    deleteDsaProblem: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/dsa-problems/${id}`, method: 'DELETE' }), invalidatesTags: ['Dsa', ...LIVE] }),
    logDsaAttempt: b.mutation<unknown, Id & Body>({
      query: ({ id, ...body }) => ({ url: `/dsa-problems/${id}/attempts`, method: 'POST', body }),
      invalidatesTags: ['Dsa', 'Revision', 'Mistake', ...LIVE],
    }),

    /* jobs */
    jobs: b.query<Job[], Record<string, string | boolean | undefined> | void>({ query: (a) => `/jobs${qs({ ...(a ?? {}) })}`, providesTags: ['Job'] }),
    job: b.query<Job, string>({ query: (id) => `/jobs/${id}`, providesTags: ['Job'] }),
    jobStats: b.query<Record<string, unknown>, void>({ query: () => '/jobs-stats', providesTags: ['Job'] }),
    createJob: b.mutation<Job, Body>({ query: (body) => ({ url: '/jobs', method: 'POST', body }), invalidatesTags: ['Job', ...LIVE] }),
    updateJob: b.mutation<Job, Id & Body>({ query: ({ id, ...body }) => ({ url: `/jobs/${id}`, method: 'PATCH', body }), invalidatesTags: ['Job', ...LIVE] }),
    moveJob: b.mutation<Job, Id & { status: string; note?: string }>({
      query: ({ id, ...body }) => ({ url: `/jobs/${id}/status`, method: 'POST', body }),
      invalidatesTags: ['Job', ...LIVE],
      async onQueryStarted({ id, status }, { dispatch, queryFulfilled, getState }) {
        // Optimistic Kanban move across every cached jobs list.
        const patches = endpoints.util.selectInvalidatedBy(getState(), ['Job']).filter((e) => e.endpointName === 'jobs')
          .map((e) => dispatch(endpoints.util.updateQueryData('jobs', e.originalArgs as Record<string, string>, (draft) => {
            const j = draft.find((x) => x.id === id);
            if (j) j.status = status as Job['status'];
          })));
        try {
          await queryFulfilled;
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),
    deleteJob: b.mutation<unknown, Id & { hard?: boolean }>({ query: ({ id, hard }) => ({ url: `/jobs/${id}${qs({ hard })}`, method: 'DELETE' }), invalidatesTags: ['Job', ...LIVE] }),
    createInterview: b.mutation<unknown, { jobId: string } & Body>({
      query: ({ jobId, ...body }) => ({ url: `/jobs/${jobId}/interviews`, method: 'POST', body }),
      invalidatesTags: ['Job', ...LIVE],
    }),
    updateInterview: b.mutation<unknown, Id & Body>({ query: ({ id, ...body }) => ({ url: `/interviews/${id}`, method: 'PATCH', body }), invalidatesTags: ['Job', ...LIVE] }),
    deleteInterview: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/interviews/${id}`, method: 'DELETE' }), invalidatesTags: ['Job', ...LIVE] }),

    /* planner */
    tasks: b.query<Task[], Record<string, string | boolean | undefined> | void>({ query: (a) => `/tasks${qs({ ...(a ?? {}) })}`, providesTags: ['Task'] }),
    overdueTasks: b.query<Task[], void>({ query: () => '/tasks/overdue', providesTags: ['Task'] }),
    createTask: b.mutation<Task, Body>({ query: (body) => ({ url: '/tasks', method: 'POST', body }), invalidatesTags: ['Task', 'Project', 'Goal', 'Job', ...LIVE] }),
    updateTask: b.mutation<Task, Id & Body>({
      query: ({ id, ...body }) => ({ url: `/tasks/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Task', 'Project', 'Goal', ...LIVE],
      async onQueryStarted({ id, ...patch }, { dispatch, queryFulfilled, getState }) {
        const patches = endpoints.util.selectInvalidatedBy(getState(), ['Task']).filter((e) => e.endpointName === 'tasks')
          .map((e) => dispatch(endpoints.util.updateQueryData('tasks', e.originalArgs as Record<string, string>, (draft) => {
            const t = draft.find((x) => x.id === id);
            if (t) Object.assign(t, patch);
          })));
        try {
          await queryFulfilled;
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),
    deleteTask: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/tasks/${id}`, method: 'DELETE' }), invalidatesTags: ['Task', 'Project', 'Goal', ...LIVE] }),
    rescheduleOverdue: b.mutation<{ moved: number }, { date?: string }>({ query: (body) => ({ url: '/tasks/reschedule-overdue', method: 'POST', body }), invalidatesTags: ['Task', ...LIVE] }),
    recurring: b.query<Recurring[], void>({ query: () => '/recurring', providesTags: ['Recurring'] }),
    createRecurring: b.mutation<Recurring, Body>({ query: (body) => ({ url: '/recurring', method: 'POST', body }), invalidatesTags: ['Recurring', 'Task', ...LIVE] }),
    updateRecurring: b.mutation<Recurring, Id & Body>({ query: ({ id, ...body }) => ({ url: `/recurring/${id}`, method: 'PATCH', body }), invalidatesTags: ['Recurring', 'Task', ...LIVE] }),
    deleteRecurring: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/recurring/${id}`, method: 'DELETE' }), invalidatesTags: ['Recurring', 'Task', ...LIVE] }),
    goals: b.query<Goal[], void>({ query: () => '/goals', providesTags: ['Goal'] }),
    createGoal: b.mutation<Goal, Body>({ query: (body) => ({ url: '/goals', method: 'POST', body }), invalidatesTags: ['Goal', ...LIVE] }),
    updateGoal: b.mutation<Goal, Id & Body>({ query: ({ id, ...body }) => ({ url: `/goals/${id}`, method: 'PATCH', body }), invalidatesTags: ['Goal', ...LIVE] }),
    deleteGoal: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/goals/${id}`, method: 'DELETE' }), invalidatesTags: ['Goal', ...LIVE] }),
    dailyReview: b.query<Record<string, unknown> | null, string>({ query: (date) => `/daily-reviews/${date}`, providesTags: ['Journal'] }),
    dailyReviews: b.query<Array<Record<string, unknown>>, { from: string; to: string }>({ query: (a) => `/daily-reviews${qs(a)}`, providesTags: ['Journal'] }),
    saveDailyReview: b.mutation<unknown, { date: string } & Body>({
      query: ({ date, ...body }) => ({ url: `/daily-reviews/${date}`, method: 'PUT', body }),
      invalidatesTags: ['Journal', 'Dashboard'],
    }),
    weeklyReview: b.query<Record<string, unknown>, string>({ query: (weekStart) => `/weekly-reviews/${weekStart}`, providesTags: ['Journal'] }),
    saveWeeklyReview: b.mutation<unknown, { weekStart: string } & Body>({
      query: ({ weekStart, ...body }) => ({ url: `/weekly-reviews/${weekStart}`, method: 'PUT', body }),
      invalidatesTags: ['Journal'],
    }),

    /* projects */
    projects: b.query<Project[], { includeArchived?: boolean } | void>({ query: (a) => `/projects${qs({ includeArchived: a?.includeArchived })}`, providesTags: ['Project'] }),
    project: b.query<Project, string>({ query: (id) => `/projects/${id}`, providesTags: ['Project', 'Task'] }),
    createProject: b.mutation<Project, Body>({ query: (body) => ({ url: '/projects', method: 'POST', body }), invalidatesTags: ['Project'] }),
    updateProject: b.mutation<Project, Id & Body>({ query: ({ id, ...body }) => ({ url: `/projects/${id}`, method: 'PATCH', body }), invalidatesTags: ['Project', ...LIVE] }),
    deleteProject: b.mutation<unknown, Id & { hard?: boolean }>({ query: ({ id, hard }) => ({ url: `/projects/${id}${qs({ hard })}`, method: 'DELETE' }), invalidatesTags: ['Project', ...LIVE] }),
    createMilestone: b.mutation<unknown, { projectId: string } & Body>({
      query: ({ projectId, ...body }) => ({ url: `/projects/${projectId}/milestones`, method: 'POST', body }),
      invalidatesTags: ['Project', ...LIVE],
    }),
    updateMilestone: b.mutation<unknown, Id & Body>({ query: ({ id, ...body }) => ({ url: `/milestones/${id}`, method: 'PATCH', body }), invalidatesTags: ['Project', ...LIVE] }),
    deleteMilestone: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/milestones/${id}`, method: 'DELETE' }), invalidatesTags: ['Project', ...LIVE] }),

    /* habits */
    habits: b.query<Habit[], { from?: string; to?: string; includeInactive?: boolean } | void>({ query: (a) => `/habits${qs({ ...(a ?? {}) })}`, providesTags: ['Habit'] }),
    createHabit: b.mutation<Habit, Body>({ query: (body) => ({ url: '/habits', method: 'POST', body }), invalidatesTags: ['Habit', ...LIVE] }),
    updateHabit: b.mutation<Habit, Id & Body>({ query: ({ id, ...body }) => ({ url: `/habits/${id}`, method: 'PATCH', body }), invalidatesTags: ['Habit', ...LIVE] }),
    deleteHabit: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/habits/${id}`, method: 'DELETE' }), invalidatesTags: ['Habit', ...LIVE] }),
    logHabit: b.mutation<unknown, Id & { date: string; status: string | null; value?: number | null }>({
      query: ({ id, ...body }) => ({ url: `/habits/${id}/logs`, method: 'POST', body }),
      invalidatesTags: ['Habit', ...LIVE],
    }),

    /* notes */
    notes: b.query<Note[], Record<string, string | undefined> | void>({ query: (a) => `/notes${qs({ ...(a ?? {}) })}`, providesTags: ['Note'] }),
    noteTags: b.query<{ tags: { name: string; count: number }[]; categories: { name: string; count: number }[] }, void>({ query: () => '/notes/tags', providesTags: ['Note'] }),
    note: b.query<Note, string>({ query: (id) => `/notes/${id}`, providesTags: ['Note'] }),
    resolveNote: b.query<{ id: string } | null, string>({ query: (title) => `/notes-resolve${qs({ title })}` }),
    createNote: b.mutation<Note, Body>({ query: (body) => ({ url: '/notes', method: 'POST', body }), invalidatesTags: ['Note', 'Topic', 'Project'] }),
    updateNote: b.mutation<Note, Id & Body>({ query: ({ id, ...body }) => ({ url: `/notes/${id}`, method: 'PATCH', body }), invalidatesTags: ['Note', 'Topic', 'Project'] }),
    deleteNote: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/notes/${id}`, method: 'DELETE' }), invalidatesTags: ['Note', 'Topic', 'Project'] }),

    /* analytics */
    analytics: b.query<Record<string, unknown>, { from: string; to: string }>({ query: (a) => `/analytics${qs(a)}`, providesTags: ['Analytics'] }),
    scoreBreakdown: b.query<Score[], { from: string; to: string }>({ query: (a) => `/analytics/score${qs(a)}`, providesTags: ['Analytics'] }),
    level: b.query<{ xp: number; level: number; progress: number; currentLevelXp: number; nextLevelXp: number; inputs: Record<string, number> }, void>({
      query: () => '/level',
      providesTags: ['Dashboard'],
    }),

    /* backup */
    importBackup: b.mutation<Record<string, unknown>, { preview: boolean; confirm?: string; backup: unknown }>({
      query: (body) => ({ url: '/backup/import', method: 'POST', body }),
      invalidatesTags: (_r, _e, a) =>
        a.preview ? [] : ['Roadmap', 'Task', 'Job', 'Note', 'Habit', 'Project', 'Goal', 'Dsa', 'Question', 'Test', 'Attempt', 'Settings', 'Revision', 'Session', 'Mistake', 'Checklist', 'Exam', ...LIVE],
    }),
    reseed: b.mutation<Record<string, number>, void>({
      query: () => ({ url: '/backup/reseed', method: 'POST' }),
      invalidatesTags: ['Roadmap', 'Dsa', 'Question', 'Checklist', 'Resource', 'Exam', ...LIVE],
    }),

    /* YouTube playlists */
    playlists: b.query<Playlist[], { roadmapId?: string; includeArchived?: boolean } | void>({
      query: (a) => `/playlists${qs({ roadmapId: a?.roadmapId, includeArchived: a?.includeArchived })}`,
      providesTags: ['Playlist'],
    }),
    playlist: b.query<Playlist, string>({ query: (id) => `/playlists/${id}`, providesTags: ['Playlist'] }),
    createPlaylist: b.mutation<Playlist & { imported: number }, Body>({ query: (body) => ({ url: '/playlists', method: 'POST', body }), invalidatesTags: ['Playlist', ...LIVE] }),
    updatePlaylist: b.mutation<Playlist, Id & Body>({ query: ({ id, ...body }) => ({ url: `/playlists/${id}`, method: 'PATCH', body }), invalidatesTags: ['Playlist', ...LIVE] }),
    deletePlaylist: b.mutation<unknown, Id>({ query: ({ id }) => ({ url: `/playlists/${id}`, method: 'DELETE' }), invalidatesTags: ['Playlist', ...LIVE] }),
    syncPlaylist: b.mutation<{ added: number; removed: number; total: number }, string>({ query: (id) => ({ url: `/playlists/${id}/sync`, method: 'POST' }), invalidatesTags: ['Playlist', ...LIVE] }),
    markPlaylist: b.mutation<{ updated: number }, Id & { watched: boolean; upToPosition?: number }>({
      query: ({ id, ...body }) => ({ url: `/playlists/${id}/mark`, method: 'POST', body }),
      invalidatesTags: ['Playlist', ...LIVE],
    }),
    updatePlaylistVideo: b.mutation<PlaylistVideo, Id & { playlistId: string; watched?: boolean; notes?: string | null }>({
      query: ({ id, playlistId: _p, ...body }) => ({ url: `/playlist-videos/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Playlist', 'Session', ...LIVE],
      async onQueryStarted({ id, playlistId, watched }, { dispatch, queryFulfilled }) {
        if (watched === undefined) return;
        const patch = dispatch(
          endpoints.util.updateQueryData('playlist', playlistId, (d) => {
            const v = d.videos?.find((x) => x.id === id);
            if (v) v.watched = watched;
          }),
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
    }),

    /* Daily productivity */
    energy: b.query<EnergyProfile, void>({ query: () => '/day-plan/energy', providesTags: ['DayPlan'] }),
    dayPlanStatus: b.query<DayPlanStatus | null, string>({ query: (date) => '/day-plan/' + date, providesTags: ['DayPlan'] }),
    previewDayPlan: b.mutation<DayPlanPreview, { date?: string; mode?: 'full' | 'rest' }>({ query: (body) => ({ url: '/day-plan/preview', method: 'POST', body }) }),
    applyDayPlan: b.mutation<{ created: number; moved: number; replaced: number }, { date: string; blocks: unknown[]; totalCommitted: number }>({
      query: (body) => ({ url: '/day-plan/apply', method: 'POST', body }),
      invalidatesTags: ['DayPlan', 'Task', ...LIVE],
    }),
    shutdownSummary: b.query<ShutdownSummary, string | void>({ query: (date) => '/shutdown/summary' + qs({ date: date ?? undefined }), providesTags: ['DayPlan', 'Task', 'Session'] }),
    shutdown: b.mutation<{ moved: number; cleared: number; createdForTomorrow: number }, Body>({
      query: (body) => ({ url: '/shutdown', method: 'POST', body }),
      invalidatesTags: ['DayPlan', 'Task', 'Journal', ...LIVE],
    }),
    distractions: b.query<{ items: { id: string; kind: string; createdAt: string }[]; byKind: { kind: string; count: number }[]; total: number }, { from?: string; to?: string } | void>({
      query: (a) => '/distractions' + qs({ from: a?.from, to: a?.to }),
      providesTags: ['DayPlan'],
    }),
    logDistraction: b.mutation<{ id: string }, { kind: string; sessionId?: string | null; note?: string | null }>({
      query: (body) => ({ url: '/distractions', method: 'POST', body }),
      invalidatesTags: ['DayPlan', 'Analytics'],
    }),
    deleteDistraction: b.mutation<unknown, string>({ query: (id) => ({ url: '/distractions/' + id, method: 'DELETE' }), invalidatesTags: ['DayPlan', 'Analytics'] }),
    timeAudit: b.query<TimeAudit, { from: string; to: string }>({ query: (a) => '/time-audit' + qs(a), providesTags: ['DayPlan', 'Analytics', 'Session', 'Task'] }),

    /* CSPDCL plan v2 */
    examPlan: b.query<ExamPlanView, void>({ query: () => '/exam/plan', providesTags: ['Plan', 'Exam', 'Topic'] }),
    tutorWorkspace: b.query<TutorWorkspace, number | void>({
      query: (day) => day ? `/exam/tutor?day=${day}` : '/exam/tutor',
      providesTags: ['Plan', 'Exam', 'Topic', 'Session', 'Revision', 'Note'],
    }),
    tutorPrompt: b.mutation<{ prompt: string; sessionId: string }, { day: number; options: TutorOptions }>({
      query: ({ day, options }) => ({ url: `/exam/tutor/${day}/prompt`, method: 'POST', body: options }),
    }),
    importTutorReport: b.mutation<TutorImportPreview, { report: TutorReport; confirmation?: string }>({
      query: (body) => ({ url: '/exam/tutor/import', method: 'POST', body }),
      invalidatesTags: (result) => result?.saved ? ['Exam', 'Plan', 'Topic', 'Roadmap', 'Revision', 'Note', ...LIVE] : [],
    }),
    tutorAudit: b.query<TutorAudit, void>({ query: () => '/exam/curriculum-audit', providesTags: ['Plan'] }),
    addExamRest: b.mutation<{ moved: number }, { from: string; to: string }>({
      query: (body) => ({ url: '/exam/plan/rest', method: 'POST', body }), invalidatesTags: ['Plan', 'Exam', ...LIVE],
    }),
    moveExamDay: b.mutation<{ date: string }, { id: string; date: string }>({
      query: ({ id, date }) => ({ url: `/exam/plan/day/${id}/date`, method: 'PATCH', body: { date } }), invalidatesTags: ['Plan', 'Exam', ...LIVE],
    }),
    reschedulePlan: b.mutation<RescheduleResult, { strategy: 'absorb' | 'shift'; apply: boolean }>({
      query: (body) => ({ url: '/exam/plan/reschedule', method: 'POST', body }),
      invalidatesTags: (_r, _e, a) => (a.apply ? ['Plan', 'Exam', 'Roadmap', 'DayPlan', ...LIVE] : []),
    }),
    updatePlanSettings: b.mutation<{ moved: number; planStart: string; planEnd: string; examDate: string | null; examBufferDays: number | null; budget: number }, { startDate?: string; dailyMinutes?: number; examDate?: string | null; masteryThreshold?: number }>({
      query: (body) => ({ url: '/exam/plan/settings', method: 'PATCH', body }),
      invalidatesTags: ['Plan', 'Exam', 'Roadmap', 'Settings', 'Me', 'DayPlan', ...LIVE],
    }),
    checkpointTest: b.mutation<{ id: string }, string>({ query: (planDayId) => ({ url: '/exam/checkpoint/' + planDayId + '/test', method: 'POST' }), invalidatesTags: ['Test', 'Plan'] }),
    subjectPerformance: b.query<SubjectPerformance[], void>({ query: () => '/exam/subject-performance', providesTags: ['Exam', 'Attempt'] }),
    verifyTopic: b.mutation<unknown, { id: string; officiallyVerified: boolean }>({
      query: ({ id, ...body }) => ({ url: '/topics/' + id + '/verification', method: 'PATCH', body }),
      invalidatesTags: ['Topic', 'Roadmap', 'Plan'],
    }),

    /* AI */
    aiStatus: b.query<{ configured: boolean; provider: string; model: string | null; usedToday: number; dailyLimit: number; maxOutputTokens: number }, void>({
      query: () => '/ai/status',
      providesTags: ['Ai'],
    }),
    aiPreview: b.mutation<{ system: string; user: string; characters: number }, Body>({ query: (body) => ({ url: '/ai/preview', method: 'POST', body }) }),
    aiRun: b.mutation<{ text: string; quiz?: { stem: string; options: string[]; correctIndex: number; explanation?: string }[]; provider: string; model: string }, Body>({
      query: (body) => ({ url: '/ai/run', method: 'POST', body }),
      invalidatesTags: ['Ai'],
    }),
    aiSaveQuiz: b.mutation<{ created: number }, Body>({ query: (body) => ({ url: '/ai/quiz/save', method: 'POST', body }), invalidatesTags: ['Question'] }),
  }),
});

export const {
  useAuthStatusQuery,
  useMeQuery,
  useLazyMeQuery,
  useLoginMutation,
  useAutoLoginMutation,
  useLogoutMutation,
  useLogoutAllMutation,
  useChangePasswordMutation,
  useSessionsQuery,
  useSettingsQuery,
  useUpdateSettingsMutation,
  useDashboardQuery,
  useNotificationsQuery,
  useSearchQuery,
  useRoadmapsQuery,
  useRoadmapQuery,
  useCreateRoadmapMutation,
  useUpdateRoadmapMutation,
  useDeleteRoadmapMutation,
  useCreateSubjectMutation,
  useUpdateSubjectMutation,
  useDeleteSubjectMutation,
  useReorderSubjectsMutation,
  useCreateTopicMutation,
  useReorderTopicsMutation,
  useTopicQuery,
  useUpdateTopicMutation,
  useDeleteTopicMutation,
  usePlanQuery,
  useUpdatePlanDayMutation,
  useCreatePlanDayMutation,
  useDeletePlanDayMutation,
  useRebaseMutation,
  useResourcesQuery,
  useCreateResourceMutation,
  useUpdateResourceMutation,
  useDeleteResourceMutation,
  useRevisionsQuery,
  useCompleteRevisionMutation,
  useSnoozeRevisionMutation,
  useActiveSessionQuery,
  useSessionsInRangeQuery,
  useStartSessionMutation,
  usePauseSessionMutation,
  useResumeSessionMutation,
  useFinishSessionMutation,
  useManualSessionMutation,
  useDeleteSessionMutation,
  useExamOverviewQuery,
  useQuestionsQuery,
  useQuestionStatsQuery,
  useCreateQuestionMutation,
  useUpdateQuestionMutation,
  useDeleteQuestionMutation,
  useBulkReviewMutation,
  useImportQuestionsMutation,
  useTestsQuery,
  useCreateTestMutation,
  useDeleteTestMutation,
  useStartAttemptMutation,
  useAttemptsQuery,
  useAttemptQuery,
  useSaveAnswerMutation,
  useSubmitAttemptMutation,
  useAttemptResultsQuery,
  useMistakesQuery,
  useCreateMistakeMutation,
  useUpdateMistakeMutation,
  useDeleteMistakeMutation,
  useWeakTopicsQuery,
  useChecklistsQuery,
  useCreateChecklistMutation,
  useDeleteChecklistMutation,
  useCreateChecklistItemMutation,
  useUpdateChecklistItemMutation,
  useDeleteChecklistItemMutation,
  useDsaProblemsQuery,
  useDsaStatsQuery,
  useDsaProblemQuery,
  useCreateDsaProblemMutation,
  useUpdateDsaProblemMutation,
  useDeleteDsaProblemMutation,
  useImportDsaSheetMutation,
  useEnglishOverviewQuery,
  useEnglishQuestionsQuery,
  useCreateEnglishQuestionMutation,
  useUpdateEnglishQuestionMutation,
  useLazyEnglishMockQuery,
  useSpeakingAttemptsQuery,
  useSaveSpeakingAttemptMutation,
  useDeleteSpeakingAttemptMutation,
  useEnglishPhrasesQuery,
  useCreatePhraseMutation,
  useUpdatePhraseMutation,
  useReviewPhraseMutation,
  useEnglishFeedbackMutation,
  useLogDsaAttemptMutation,
  useJobsQuery,
  useJobQuery,
  useJobStatsQuery,
  useCreateJobMutation,
  useUpdateJobMutation,
  useMoveJobMutation,
  useDeleteJobMutation,
  useCreateInterviewMutation,
  useUpdateInterviewMutation,
  useDeleteInterviewMutation,
  useTasksQuery,
  useOverdueTasksQuery,
  useCreateTaskMutation,
  useUpdateTaskMutation,
  useDeleteTaskMutation,
  useRescheduleOverdueMutation,
  useRecurringQuery,
  useCreateRecurringMutation,
  useUpdateRecurringMutation,
  useDeleteRecurringMutation,
  useGoalsQuery,
  useCreateGoalMutation,
  useUpdateGoalMutation,
  useDeleteGoalMutation,
  useDailyReviewQuery,
  useDailyReviewsQuery,
  useSaveDailyReviewMutation,
  useWeeklyReviewQuery,
  useSaveWeeklyReviewMutation,
  useProjectsQuery,
  useProjectQuery,
  useCreateProjectMutation,
  useUpdateProjectMutation,
  useDeleteProjectMutation,
  useCreateMilestoneMutation,
  useUpdateMilestoneMutation,
  useDeleteMilestoneMutation,
  useHabitsQuery,
  useCreateHabitMutation,
  useUpdateHabitMutation,
  useDeleteHabitMutation,
  useLogHabitMutation,
  useNotesQuery,
  useNoteTagsQuery,
  useNoteQuery,
  useLazyResolveNoteQuery,
  useCreateNoteMutation,
  useUpdateNoteMutation,
  useDeleteNoteMutation,
  useAnalyticsQuery,
  useScoreBreakdownQuery,
  useLevelQuery,
  useImportBackupMutation,
  useReseedMutation,
  useAiStatusQuery,
  useAiPreviewMutation,
  useAiRunMutation,
  useAiSaveQuizMutation,
  usePlaylistsQuery,
  usePlaylistQuery,
  useCreatePlaylistMutation,
  useUpdatePlaylistMutation,
  useDeletePlaylistMutation,
  useSyncPlaylistMutation,
  useMarkPlaylistMutation,
  useUpdatePlaylistVideoMutation,
  useEnergyQuery,
  useDayPlanStatusQuery,
  usePreviewDayPlanMutation,
  useApplyDayPlanMutation,
  useShutdownSummaryQuery,
  useShutdownMutation,
  useDistractionsQuery,
  useLogDistractionMutation,
  useDeleteDistractionMutation,
  useTimeAuditQuery,
  useExamPlanQuery,
  useTutorWorkspaceQuery,
  useTutorPromptMutation,
  useImportTutorReportMutation,
  useTutorAuditQuery,
  useAddExamRestMutation,
  useMoveExamDayMutation,
  useReschedulePlanMutation,
  useUpdatePlanSettingsMutation,
  useCheckpointTestMutation,
  useSubjectPerformanceQuery,
  useVerifyTopicMutation,
  useAiReadingQuery,useLazyAiReadingQuery, useLaunchAiProjectMutation, useAiCourseQuery,
  useInstallAiCourseMutation,
  useUpdateAiCourseSettingsMutation,
  useReadinessQuery,
  useNowQuery,
  useMistakeReviewQuery,
  useReviewMistakeMutation,
  useAutoBackupQuery,
  useRunAutoBackupMutation,
} = endpoints;
