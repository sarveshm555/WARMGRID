import { Router } from 'express';
import { z } from 'zod';
import type { IRepository } from '../db/repository.js';
import {
  requireAuth,
  requireRole,
  toPublicUser,
} from '../middleware/auth.js';
import { AppError, validateBody } from '../middleware/validate.js';
import { generateAllocationRecommendations } from '../services/allocationEngine.js';
import { notificationService } from '../services/notificationService.js';
import { telemetryService } from '../services/telemetryService.js';

const ReserveSchema = z.object({
  inventoryId: z.string().min(3).max(80),
  requirementId: z.string().min(3).max(80),
  quantity: z.number().int().min(1).max(100000),
  expectedInventoryVersion: z.number().int().positive().optional(),
  expectedRequirementVersion: z.number().int().positive().optional(),
  assignVolunteerId: z.string().min(3).max(80).optional(),
});

export function createAllocationsRouter(repo: IRepository) {
  const router = Router();

  router.get('/recommendations', requireAuth, async (req, res, next) => {
    try {
      const { category, requirementId } = req.query as Record<
        string,
        string | undefined
      >;
      const [requirements, inventory, centres, users] = await Promise.all([
        repo.listRequirements(),
        repo.listInventory(),
        repo.listCentres(),
        repo.listUsers(),
      ]);

      const recommendations = generateAllocationRecommendations({
        requirements,
        inventory,
        centres,
        volunteers: users.map((u) => toPublicUser(u, req.user)),
        filterCategory: category,
        filterRequirementId: requirementId,
      });

      res.json({
        generatedAt: new Date().toISOString(),
        algorithm: 'warmgrid-deterministic-weighted-v1',
        weights: {
          urgency: 40,
          proximity: 25,
          sufficiencyAndCondition: 20,
          volunteerReadiness: 15,
        },
        recommendations,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/reserve',
    requireAuth,
    requireRole('ADMIN', 'COLLECTION_MANAGER', 'SHELTER_COORDINATOR'),
    validateBody(ReserveSchema),
    async (req, res, next) => {
      try {
        const [requirements, inventory, centres, users] = await Promise.all([
          repo.listRequirements(),
          repo.listInventory(),
          repo.listCentres(),
          repo.listUsers(),
        ]);

        const recs = generateAllocationRecommendations({
          requirements,
          inventory,
          centres,
          volunteers: users.map((u) => toPublicUser(u, req.user)),
          filterRequirementId: req.body.requirementId,
        });
        const matchedRec = recs.find(
          (r) => r.inventoryId === req.body.inventoryId
        );

        let assignVolunteerName: string | undefined;
        if (req.body.assignVolunteerId) {
          const vol = await repo.getUserById(req.body.assignVolunteerId);
          if (!vol || vol.role !== 'VOLUNTEER') {
            throw new AppError(
              400,
              'INVALID_VOLUNTEER',
              'Assigned user must be a valid active volunteer'
            );
          }
          assignVolunteerName = vol.name;
        }

        const result = await repo.reserveInventoryAtomically({
          inventoryId: req.body.inventoryId,
          requirementId: req.body.requirementId,
          quantity: req.body.quantity,
          expectedInventoryVersion: req.body.expectedInventoryVersion,
          expectedRequirementVersion: req.body.expectedRequirementVersion,
          allocationScore: matchedRec?.breakdown.totalScore ?? 50,
          allocationExplanation:
            matchedRec?.explanation ??
            `Direct coordinator reservation of ${req.body.quantity} units.`,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          assignVolunteerId: req.body.assignVolunteerId,
          assignVolunteerName,
        });

        await telemetryService.putMetric(
          'InventoryUnitsReserved',
          req.body.quantity,
          'Count',
          { Category: result.inventory.category }
        );

        await notificationService.dispatchAlert(repo, {
          severity: 'INFO',
          channel: 'SNS',
          title: `Allocation Reserved: ${req.body.quantity} ${result.inventory.category}`,
          message: `Reserved ${req.body.quantity} ${result.inventory.itemName} from ${result.inventory.centreName} for ${result.requirement.shelterName}. Delivery ${result.delivery.id} created.`,
          relatedEntityId: result.delivery.id,
        });

        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
