import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HttpError } from '../lib/http-error';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'Route not found' });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON body' });
    return;
  }
  // Lab 07 F4: other body-parser errors (too large, bad charset...) are the client's fault.
  // Keep their 4xx status but send our own generic message, never the library's.
  const status = (err as { status?: unknown } | null)?.status;
  if ((err as { expose?: unknown } | null)?.expose === true && typeof status === 'number' && status >= 400 && status < 500) {
    res.status(status).json({ error: status === 413 ? 'Request body too large' : 'Invalid request body' });
    return;
  }

  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
};
