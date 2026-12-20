import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config/env.js';
import type { IRepository } from '../db/repository.js';
import { buildSimulatedDemoSnapshot } from '../db/seed.js';
import {
  requireAuth,
  requireRole,
  toPublicUser,
} from '../middleware/auth.js';
import { createAuthRateLimiter } from '../middleware/rateLimit.js';
import { AppError, validateBody } from '../middleware/validate.js';
import { AuthService } from '../services/authService.js';

const RegisterSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(150),
  password: z.string().min(8).max(120),
  role: z.enum(['SHELTER_COORDINATOR', 'COLLECTION_MANAGER', 'VOLUNTEER']),
  city: z.string().min(2).max(80),
  phone: z.string().min(6).max(30).optional(),
  vehicleType: z.string().max(60).optional(),
  organizationId: z.string().max(60).optional(),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const UpdateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  city: z.string().min(2).max(80).optional(),
  phone: z.string().min(6).max(30).optional(),
  vehicleType: z.string().max(60).optional(),
  active: z.boolean().optional(),
});

export function createAuthRouter(repo: IRepository) {
  const router = Router();
  const authService = new AuthService(repo);
  const authLimiter = createAuthRateLimiter({ windowMs: 60_000, maxAttempts: 40 });

  router.post(
    '/register',
    authLimiter,
    validateBody(RegisterSchema),
    async (req, res, next) => {
      try {
        const result = await authService.register(req.body);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/login',
    authLimiter,
    validateBody(LoginSchema),
    async (req, res, next) => {
      try {
        const result = await authService.login(req.body);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      let user = await repo.getUserById(req.user!.sub);
      if (!user && req.user!.email) {
        user = await repo.getUserByEmail(req.user!.email);
      }
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User profile not found');
      }
      res.json({
        user: toPublicUser(user, req.user),
        mode: config.mode,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/me',
    requireAuth,
    validateBody(UpdateProfileSchema),
    async (req, res, next) => {
      try {
        const updated = await repo.updateUser(req.user!.sub, req.body);
        res.json({ user: toPublicUser(updated, req.user) });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/reset-demo',
    requireAuth,
    requireRole('ADMIN'),
    async (req, res, next) => {
      try {
        if (config.mode === 'aws') {
          throw new AppError(
            403,
            'DEMO_RESET_DISABLED_IN_AWS',
            'Demo database reset is restricted to local evaluation mode'
          );
        }
        await repo.resetAndSeed(buildSimulatedDemoSnapshot());
        res.json({
          reset: true,
          message: 'Simulated demo dataset restored cleanly.',
          resetBy: req.user!.email,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
