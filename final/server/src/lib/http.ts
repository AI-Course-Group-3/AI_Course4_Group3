import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { z, type ZodTypeAny } from 'zod';
import { AppError } from './errors';

/** Same envelope as the old ApiResponse<T>: { success, message, data, timestamp, traceId }. */
export function ok<T>(res: Response, data: T, message = 'Thao tác thành công', status = 200) {
  return res.status(status).json({
    success: true,
    message,
    data,
    timestamp: new Date(),
    traceId: res.locals.traceId as string | undefined,
  });
}

/** Wrap an async route handler so rejected promises reach the error middleware (Express 4). */
export const handler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

const zodFieldErrors = (error: z.ZodError) => {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
};

/** Validate a request body; throws the old "Dữ liệu gửi lên không hợp lệ!" 400 with field errors. */
export function parseBody<S extends ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    throw new AppError('Dữ liệu gửi lên không hợp lệ!', 400, zodFieldErrors(result.error));
  }
  return result.data;
}

/** Validate query parameters. Empty strings mean "no filter" (CLAUDE.md rule). */
export function parseQuery<S extends ZodTypeAny>(schema: S, query: unknown): z.infer<S> {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries((query ?? {}) as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim() === '') continue;
    cleaned[k] = v;
  }
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new AppError(`Tham số yêu cầu không đúng định dạng: ${first?.path.join('.') ?? ''}`, 400, zodFieldErrors(result.error));
  }
  return result.data;
}

const idSchema = z.coerce.number().int().positive();

/** Validate a numeric path parameter such as :id. */
export function parseId(req: Request, name = 'id'): number {
  const result = idSchema.safeParse(req.params[name]);
  if (!result.success) throw new AppError(`Tham số yêu cầu không đúng định dạng: ${name}`, 400);
  return result.data;
}
