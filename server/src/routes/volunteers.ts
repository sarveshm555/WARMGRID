import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { IRepository } from '../db/repository.js';
import {
  requireAuth,
  requireRole,
  toPublicUser,
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { hashPassword } from '../services/authService.js';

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
    validateBody(RegisterVolunteerSchema),
    async (req, res, next) => {
      try {
        const now = new Date().toISOString();
        const record = await repo.createUser({
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          name: req.body.name,
          email: req.body.email.toLowerCase(),
          passwordHash: hashPassword(req.body.password),
          role: 'VOLUNTEER',
          city: req.body.city,
          phone: req.body.phone,
          vehicleType: req.body.vehicleType,
          active: true,
          isSimulated: false,
          createdAt: now,
          updatedAt: now,
        });

        await repo.addAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorUserId: record.id,
          actorRole: 'VOLUNTEER',
          action: 'VOLUNTEER_REGISTERED',
          entityType: 'USER',
          entityId: record.id,
          summary: `Volunteer ${record.name} registered in ${record.city} (${record.vehicleType})`,
          createdAt: now,
        });

        res.status(201).json({ volunteer: toPublicUser(record) });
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
