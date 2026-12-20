import { Router } from 'express';
import { z } from 'zod';
import type { IRepository } from '../db/repository.js';
import {
  requireAuth,
  requireRole,
  toPublicUser,
} from '../middleware/auth.js';
import { createAuthRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { AuthService } from '../services/authService.js';

const RegisterVolunteerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(150),
  password: z.string().min(8).max(120),
  city: z.string().min(2).max(80),
  phone: z.string().min(6).max(30).optional(),
  vehicleType: z.string().min(2).max(60),
});

const ClaimSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
});

export function createVolunteersRouter(repo: IRepository) {
  const router = Router();
  const authService = new AuthService(repo);
  const authLimiter = createAuthRateLimiter({ windowMs: 60_000, maxAttempts: 40 });

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const users = await repo.listUsers();
      const volunteers = users
        .filter((u) => u.role === 'VOLUNTEER')
        .map((u) => toPublicUser(u, req.user));
      res.json({ volunteers });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/register',
    authLimiter,
    validateBody(RegisterVolunteerSchema),
    async (req, res, next) => {
      try {
        const result = await authService.register({
          ...req.body,
          role: 'VOLUNTEER',
        });
        res.status(201).json({ volunteer: result.user, token: result.token });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/assignments', requireAuth, async (req, res, next) => {
    try {
      const { status, mine } = req.query as Record<string, string | undefined>;
      let deliveries = await repo.listDeliveries();
      if (status) {
        deliveries = deliveries.filter((d) => d.status === status);
      }
      if (mine === 'true') {
        deliveries = deliveries.filter((d) => d.volunteerId === req.user!.sub);
      }
      res.json({ assignments: deliveries });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/assignments/:id/claim',
    requireAuth,
    requireRole('VOLUNTEER', 'ADMIN'),
    validateBody(ClaimSchema),
    async (req, res, next) => {
      try {
        const assignment = await repo.claimDeliveryAtomically({
          deliveryId: req.params.id,
          volunteerId: req.user!.sub,
          volunteerName: req.user!.name,
          expectedVersion: req.body.expectedVersion,
        });
        res.json({ assignment });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
