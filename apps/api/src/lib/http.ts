import type { Request, Response } from 'express';
import { z, type ZodTypeAny } from 'zod';
import { Prisma } from '@prisma/client';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fieldErrors?: Record<string, string[]>,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);
export const badRequest = (message: string, details?: unknown) => new AppError(400, 'BAD_REQUEST', message, undefined, details);

function zodToAppError(err: z.ZodError): AppError {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid', fieldErrors);
}

export function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.output<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw zodToAppError(r.error);
  return r.data;
}

export const body = <T extends ZodTypeAny>(req: Request, schema: T): z.output<T> => parse(schema, req.body ?? {});
export const query = <T extends ZodTypeAny>(req: Request, schema: T): z.output<T> => parse(schema, req.query ?? {});

const idSchema = z.string().uuid('Invalid id');
export function param(req: Request, name = 'id'): string {
  const raw = req.params[name];
  const r = idSchema.safeParse(raw);
  // Malformed ids behave like absent resources (no information leak).
  if (!r.success) throw notFound();
  return r.data;
}

export const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ data });
export const list = (res: Response, data: unknown[], meta?: Record<string, unknown>) =>
  res.json({ data, meta: meta ?? { total: data.length } });

export function mapPrismaError(err: unknown): AppError | null {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return conflict('A record with the same unique value already exists');
    if (err.code === 'P2025') return notFound();
    if (err.code === 'P2003') return badRequest('A linked record does not exist');
  }
  return null;
}

/** Strip undefined so Prisma `update` leaves those columns untouched. */
export function defined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
