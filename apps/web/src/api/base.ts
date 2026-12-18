import { createApi, fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';

export interface ApiError {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[]>;
  details?: unknown;
}

export function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

const raw = fetchBaseQuery({
  baseUrl: '/api/v1',
  credentials: 'same-origin',
  prepareHeaders: (headers) => {
    const csrf = readCookie('lu_csrf');
    if (csrf) headers.set('X-CSRF-Token', csrf);
    return headers;
  },
});

/** Unwraps `{ data }` envelopes and broadcasts session expiry. */
const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, api, extra) => {
  const result = await raw(args, api, extra);
  if (result.error?.status === 401) {
    const url = typeof args === 'string' ? args : args.url;
    if (!url.startsWith('/auth/login')) window.dispatchEvent(new CustomEvent('levelup:unauthorized'));
  }
  if (result.data && typeof result.data === 'object' && 'data' in (result.data as object)) {
    const body = result.data as { data: unknown; meta?: unknown };
    return { ...result, data: body.meta ? { items: body.data, meta: body.meta } : body.data };
  }
  return result;
};

export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  const e = err as { data?: { error?: ApiError }; status?: number | string; error?: string } | undefined;
  if (e?.data?.error?.message) return e.data.error.message;
  if (e?.status === 'FETCH_ERROR') return 'Cannot reach the server. Is the API running?';
  return e?.error ?? fallback;
}

export function apiError(err: unknown): ApiError | null {
  return ((err as { data?: { error?: ApiError } })?.data?.error as ApiError) ?? null;
}

export const TAGS = [
  'Me',
  'Settings',
  'Dashboard',
  'Roadmap',
  'Topic',
  'Plan',
  'Resource',
  'Revision',
  'Session',
  'Question',
  'Test',
  'Attempt',
  'Mistake',
  'Checklist',
  'Exam',
  'Dsa',
  'Job',
  'Task',
  'Recurring',
  'Goal',
  'Project',
  'Habit',
  'Note',
  'Journal',
  'Analytics',
  'Notification',
  'Ai',
  'Playlist',
  'DayPlan',
  'English',
  'Insights',
  'Course',
] as const;

export const api = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: TAGS,
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: () => ({}),
});
