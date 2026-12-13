import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

/** Give every request a trace id (header X-Trace-Id), like the old TraceIdFilter. */
export const traceId: RequestHandler = (req, res, next) => {
  const incoming = req.header('X-Trace-Id');
  const id = incoming && incoming.trim() ? incoming.trim().slice(0, 64) : `roms-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  res.locals.traceId = id;
  res.setHeader('X-Trace-Id', id);
  next();
};
