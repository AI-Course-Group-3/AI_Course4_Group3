// Business errors, ported from the old AppException / ResourceNotFoundException.
export class AppError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400,
    public readonly errors?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 404);
    this.name = 'NotFoundError';
  }
}

export const badRequest = (message: string) => new AppError(message, 400);
export const forbidden = (message: string) => new AppError(message, 403);
export const conflict = (message: string) => new AppError(message, 409);
export const unauthorized = (message: string) => new AppError(message, 401);
