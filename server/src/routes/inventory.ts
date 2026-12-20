import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { IRepository } from '../db/repository.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  AppError,
  ItemConditionSchema,
  SupplyCategorySchema,
  validateBody,
} from '../middleware/validate.js';

const CreateCentreSchema = z.object({
  name: z.string().min(3).max(120),
  city: z.string().min(2).max(80),
  address: z.string().min(5).max(200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  operatingHours: z.string().min(3).max(80).default('08:00 - 21:00 IST'),
});

const CreateInventorySchema = z.object({
  centreId: z.string().min(3).max(80),
  category: SupplyCategorySchema,
  itemName: z.string().min(2).max(140),
  condition: ItemConditionSchema,
  quantity: z.number().int().min(1).max(100000),
  unitWeightKg: z.number().min(0.05).max(100).default(1.5),
  donorLabel: z.string().min(2).max(120).default('Community Donor Batch'),
});

const UpdateInventorySchema = z.object({
  deltaAvailable: z.number().int().min(-50000).max(50000).optional(),
  condition: ItemConditionSchema.optional(),
  itemName: z.string().min(2).max(140).optional(),
  expectedVersion: z.number().int().positive().optional(),
});

export function createInventoryRouter(repo: IRepository) {
  const router = Router();

  router.get('/centres', requireAuth, async (_req, res, next) => {
    try {
      const centres = await repo.listCentres();
      res.json({ centres });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/centres',
    requireAuth,
    requireRole('ADMIN', 'COLLECTION_MANAGER'),
    validateBody(CreateCentreSchema),
    async (req, res, next) => {
      try {
        const now = new Date().toISOString();
        const centre = await repo.createCentre({
          id: `ctr-${crypto.randomUUID().slice(0, 8)}`,
          ...req.body,
          managerUserId: req.user!.sub,
          isSimulated: false,
          createdAt: now,
          updatedAt: now,
        });
        await repo.addAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          action: 'CENTRE_REGISTERED',
          entityType: 'CENTRE',
          entityId: centre.id,
          summary: `Registered collection centre ${centre.name} (${centre.city})`,
          createdAt: now,
        });
        res.status(201).json({ centre });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const { centreId, category, condition } = req.query as Record<
        string,
        string | undefined
      >;
      let items = await repo.listInventory();
      if (centreId) items = items.filter((b) => b.centreId === centreId);
      if (category) items = items.filter((b) => b.category === category);
      if (condition) items = items.filter((b) => b.condition === condition);
      res.json({ inventory: items });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireRole('ADMIN', 'COLLECTION_MANAGER'),
    validateBody(CreateInventorySchema),
    async (req, res, next) => {
      try {
        const centre = await repo.getCentreById(req.body.centreId);
        if (!centre) {
          throw new AppError(
            404,
            'CENTRE_NOT_FOUND',
            'Collection centre does not exist'
          );
        }
        const now = new Date().toISOString();
        const batch = await repo.createInventoryBatch({
          id: `inv-${crypto.randomUUID().slice(0, 8)}`,
          centreId: centre.id,
          centreName: centre.name,
          category: req.body.category,
          itemName: req.body.itemName,
          condition: req.body.condition,
          totalQuantity: req.body.quantity,
          availableQuantity: req.body.quantity,
          reservedQuantity: 0,
          distributedQuantity: 0,
          unitWeightKg: req.body.unitWeightKg,
          donorLabel: req.body.donorLabel,
          version: 1,
          isSimulated: centre.isSimulated,
          createdAt: now,
          updatedAt: now,
        });
        await repo.addAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          action: 'INVENTORY_ADDED',
          entityType: 'INVENTORY',
          entityId: batch.id,
          summary: `Logged ${batch.availableQuantity} ${batch.category} (${batch.itemName}, ${batch.condition}) at ${centre.name}`,
          createdAt: now,
        });
        res.status(201).json({ batch });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id',
    requireAuth,
    requireRole('ADMIN', 'COLLECTION_MANAGER'),
    validateBody(UpdateInventorySchema),
    async (req, res, next) => {
      try {
        const updated = await repo.updateInventoryStock(req.params.id, req.body);
        await repo.addAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          action: 'INVENTORY_UPDATED',
          entityType: 'INVENTORY',
          entityId: updated.id,
          summary: `Updated inventory ${updated.id} (${updated.itemName}): available=${updated.availableQuantity}, version=v${updated.version}`,
          createdAt: new Date().toISOString(),
        });
        res.json({ batch: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/reservations', requireAuth, async (req, res, next) => {
    try {
      const { centreId, status } = req.query as Record<
        string,
        string | undefined
      >;
      let reservations = await repo.listReservations();
      if (centreId)
        reservations = reservations.filter((r) => r.centreId === centreId);
      if (status) reservations = reservations.filter((r) => r.status === status);
      res.json({ reservations });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
