import type { Request, RequestHandler } from 'express';
import { AppError } from '../lib/errors';

// Token-bucket limiter per client IP (port of the Bucket4j RateLimitingService), kept in memory.
class TokenBucketLimiter {
  private buckets = new Map<string, { tokens: number; updatedAt: number }>();
  constructor(
    private readonly capacity: number,
    private readonly refillMs: number,
  ) {}

  tryConsume(key: string): boolean {
    const now = Date.now();
    const b = this.buckets.get(key) ?? { tokens: this.capacity, updatedAt: now };
    const refill = ((now - b.updatedAt) / this.refillMs) * this.capacity;
    b.tokens = Math.min(this.capacity, b.tokens + refill);
    b.updatedAt = now;
    if (b.tokens < 1) {
      this.buckets.set(key, b);
      return false;
    }
    b.tokens -= 1;
    this.buckets.set(key, b);
    if (this.buckets.size > 10_000) this.buckets.delete(this.buckets.keys().next().value as string);
    return true;
  }

  reset() {
    this.buckets.clear();
  }
}

export const otpLimiter = new TokenBucketLimiter(3, 10 * 60 * 1000); // 3 requests / 10 min
export const authLimiter = new TokenBucketLimiter(10, 5 * 60 * 1000); // 10 attempts / 5 min

export const clientIp = (req: Request) => {
  const fwd = req.header('X-Forwarded-For');
  if (fwd) return fwd.split(',')[0].trim();
  const real = req.header('X-Real-IP');
  if (real) return real.trim();
  return req.socket.remoteAddress ?? 'unknown';
};

export const limitOtp: RequestHandler = (req, _res, next) => {
  if (!otpLimiter.tryConsume(clientIp(req))) {
    return next(new AppError('Bạn đã gửi yêu cầu OTP quá số lần cho phép (3 lần / 10 phút). Vui lòng thử lại sau!', 429));
  }
  next();
};

export const limitAuth: RequestHandler = (req, _res, next) => {
  if (!authLimiter.tryConsume(clientIp(req))) {
    return next(new AppError('Bạn đã thử đăng nhập / xác thực mã PIN quá nhiều lần. Vui lòng thử lại sau 5 phút!', 429));
  }
  next();
};
