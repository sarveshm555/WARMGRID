import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { IRepository } from '../db/repository.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  AppError,
  SupplyCategorySchema,
  UrgencyLevelSchema,
  validateBody,
} from '../middleware/validate.js';
import { notificationService } from '../services/notificationService.js';

const CreateShelterSchema = z.object({
  name: z.string().min(3).max(120),
  city: z.string().min(2).max(80),
  address: z.string().min(5).max(200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  capacity: z.number().int().min(5).max(50000),
  currentOccupancy: z.number().int().min(0).max(50000),
  contactName: z.string().min(2).max(100),
});

const CreateRequirementSchema = z.object({
  shelterId: z.string().min(3).max(80),
  category: SupplyCategorySchema,
  quantityRequested: z.number().int().min(1).max(100000),
  urgency: UrgencyLevelSchema,
  notes: z.string().max(400).optional(),
});

const UpdateRequirementSchema = z.object({
  quantityRequested: z.number().int().min(1).max(100000).optional(),
  urgency: UrgencyLevelSchema.optional(),
  notes: z.string().max(400).optional(),
  status: z.enum(['OPEN', 'CANCELLED']).optional(),
});

export function createSheltersRouter(repo: IRepository) {
  const router = Router();

  router.get('/', requireAuth, async (_req, res, next) => {
    try {
      const shelters = await repo.listShelters();
      res.json({ shelters });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireRole('ADMIN', 'SHELTER_COORDINATOR'),
    validateBody(CreateShelterSchema),
    async (req, res, next) => {
      try {
        if (req.body.currentOccupancy > req.body.capacity) {
          throw new AppError(
            400,
            'INVALID_OCCUPANCY',
            'Current occupancy cannot exceed shelter capacity'
          );
        }
        const now = new Date().toISOString();
        const shelter = await repo.createShelter({
          id: `shl-${crypto.randomUUID().slice(0, 8)}`,
          ...req.body,
          coordinatorUserId: req.user!.sub,
          verified: true,
          isSimulated: false,
          createdAt: now,
          updatedAt: now,
        });

        await repo.addAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          action: 'SHELTER_REGISTERED',
          entityType: 'SHELTER',
          entityId: shelter.id,
          summary: `Registered shelter ${shelter.name} (${shelter.city}, cap ${shelter.capacity})`,
          createdAt: now,
        });

        res.status(201).json({ shelter });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/requirements', requireAuth, async (req, res, next) => {
    try {
      const { shelterId, status, urgency, category } = req.query as Record<
        string,
        string | undefined
      >;
      let items = await repo.listRequirements();
      if (shelterId) items = items.filter((r) => r.shelterId === shelterId);
      if (status) items = items.filter((r) => r.status === status);
      if (urgency) items = items.filter((r) => r.urgency === urgency);
      if (category) items = items.filter((r) => r.category === category);
      res.json({ requirements: items });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/requirements',
    requireAuth,
    requireRole('ADMIN', 'SHELTER_COORDINATOR'),
    validateBody(CreateRequirementSchema),
    async (req, res, next) => {
      try {
        const shelter = await repo.getShelterById(req.body.shelterId);
        if (!shelter) {
          throw new AppError(
            404,
            'SHELTER_NOT_FOUND',
            'Target shelter not found'
          );
        }
        const now = new Date().toISOString();
        const requirement = await repo.createRequirement({
          id: `req-${crypto.randomUUID().slice(0, 8)}`,
          shelterId: shelter.id,
          shelterName: shelter.name,
          category: req.body.category,
          quantityRequested: req.body.quantityRequested,
          quantityReserved: 0,
          quantityFulfilled: 0,
          urgency: req.body.urgency,
          location: {
            city: shelter.city,
            address: shelter.address,
            latitude: shelter.latitude,
            longitude: shelter.longitude,
          },
          notes: req.body.notes,
          status: 'OPEN',
          version: 1,
          isSimulated: shelter.isSimulated,
          createdAt: now,
          updatedAt: now,
        });

        await repo.addAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          action: 'REQUIREMENT_SUBMITTED',
          entityType: 'REQUIREMENT',
          entityId: requirement.id,
          summary: `${shelter.name} requested ${requirement.quantityRequested} ${requirement.category} [${requirement.urgency}]`,
          createdAt: now,
        });

        if (requirement.urgency === 'CRITICAL') {
          await notificationService.dispatchAlert(repo, {
            severity: 'CRITICAL',
            channel: 'SNS',
            title: `Critical Shelter Need: ${requirement.quantityRequested} ${requirement.category}`,
            message: `${shelter.name} (${shelter.city}) submitted a CRITICAL request for ${requirement.quantityRequested} ${requirement.category}.`,
            relatedEntityId: requirement.id,
          });
        }

        res.status(201).json({ requirement });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/requirements/:id',
    requireAuth,
    requireRole('ADMIN', 'SHELTER_COORDINATOR'),
    validateBody(UpdateRequirementSchema),
    async (req, res, next) => {
      try {
        const updated = await repo.updateRequirement(req.params.id, req.body);
        await repo.addAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          action: 'REQUIREMENT_UPDATED',
          entityType: 'REQUIREMENT',
          entityId: updated.id,
          summary: `Updated requirement ${updated.id} (${updated.category}: ${updated.quantityRequested} units, ${updated.urgency}, ${updated.status})`,
          createdAt: new Date().toISOString(),
        });
        res.json({ requirement: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
