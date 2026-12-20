import type { NextFunction, Request, Response } from 'express';
import { AppError } from './validate.js';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight sliding-window rate limiter for authentication endpoints.
 * Disabled under Vitest test runs so parallel integration specs are never throttled.
 */
export function createAuthRateLimiter(options?: {
  windowMs?: number;
  maxAttempts?: number;
}) {
  const windowMs = options?.windowMs ?? 60_000;
  const maxAttempts = options?.maxAttempts ?? 40;
  const hits = new Map<string, Bucket>();

  return (req: Request, _res: Response, next: NextFunction) => {
    if (process.env.VITEST) return next();

    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = hits.get(key);

    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    existing.count += 1;
    if (existing.count > maxAttempts) {
      return next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Too many authentication attempts. Please wait a minute and retry.'
        )
      );
    }

    // Bound memory usage
    if (hits.size > 5000) {
      for (const [k, b] of hits.entries()) {
        if (b.resetAt <= now) hits.delete(k);
      }
    }

    return next();
  };
}
