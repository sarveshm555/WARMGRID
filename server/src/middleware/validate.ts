import type { NextFunction, Request, Response } from 'express';
import { z, type ZodSchema } from 'zod';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function sanitizeText(value: string): string {
  return value
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim();
}

export function sanitizeObject<T>(input: T): T {
  if (typeof input === 'string') {
    return sanitizeText(input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeObject(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      out[key] = sanitizeObject(val);
    }
    return out as T;
  }
  return input;
}

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(sanitizeObject(req.body));
    if (!parsed.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload', {
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        })
      );
    }
    req.body = parsed.data;
    return next();
  };
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(sanitizeObject(req.query));
    if (!parsed.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters', {
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        })
      );
    }
    req.query = parsed.data as unknown as Request['query'];
    return next();
  };
}

export const SupplyCategorySchema = z.enum([
  'BLANKETS',
  'JACKETS',
  'THERMALS',
  'SLEEPING_BAGS',
  'GLOVES_CAPS',
  'HEATERS',
  'HYGIENE_KITS',
]);

export const UrgencyLevelSchema = z.enum([
  'CRITICAL',
  'HIGH',
  'MEDIUM',
  'LOW',
]);

export const ItemConditionSchema = z.enum([
  'NEW',
  'EXCELLENT',
  'GOOD',
  'FAIR',
]);

export const UserRoleSchema = z.enum([
  'ADMIN',
  'SHELTER_COORDINATOR',
  'COLLECTION_MANAGER',
  'VOLUNTEER',
]);
