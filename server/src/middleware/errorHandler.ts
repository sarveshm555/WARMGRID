import type { NextFunction, Request, Response } from 'express';
import { AppError } from './validate.js';
import { telemetryService } from '../services/telemetryService.js';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      telemetryService.logError('API_ERROR', err.message, {
        path: req.originalUrl,
        method: req.method,
        code: err.code,
      });
    }
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  const message =
    err instanceof Error ? err.message : 'An unexpected internal error occurred';

  telemetryService.logError('UNHANDLED_EXCEPTION', message, {
    path: req.originalUrl,
    method: req.method,
  });

  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message:
        process.env.NODE_ENV === 'production'
          ? 'An internal server error occurred'
          : message,
    },
  });
}
