import type { ErrorRequestHandler } from 'express';
import { AppError } from '../lib/errors';

// Port of GlobalExceptionHandler. Errors keep the old envelope (success:false, message) and
// also carry `error` so they follow the course convention { "error": "<message>" }.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const traceId = res.locals.traceId as string | undefined;
  let status = 500;
  let message = 'Đã xảy ra lỗi hệ thống nội bộ';
  let errors: unknown;

  if (err instanceof AppError) {
    status = err.status;
    message = err.message;
    errors = err.errors;
  } else if (err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.parse.failed') {
    status = 400;
    message = 'Dữ liệu gửi lên không đúng định dạng JSON!';
  } else if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'LIMIT_FILE_SIZE') {
    status = 400;
    message = 'Dung lượng hình ảnh không được vượt quá 5MB!';
  } else {
    console.error('[TraceID: %s] Lỗi hệ thống nội bộ chưa kiểm soát:', traceId, err);
  }
  if (status >= 400 && status < 500) {
    console.warn(`[TraceID: ${traceId}] ${status}: ${message}`);
  }
  res.status(status).json({
    success: false,
    message,
    error: message,
    ...(errors ? { errors } : {}),
    timestamp: new Date(),
    traceId,
  });
};
