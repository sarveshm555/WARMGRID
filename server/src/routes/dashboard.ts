import { Router } from 'express';
import { config } from '../config/env.js';
import type { IRepository } from '../db/repository.js';
import { requireAuth, toPublicUser } from '../middleware/auth.js';
import { AiIntelligenceService } from '../services/aiService.js';
import {
  generateAllocationRecommendations,
  getRemainingDemand,
} from '../services/allocationEngine.js';

export function createDashboardRouter(repo: IRepository) {
  const router = Router();
  const aiService = new AiIntelligenceService(repo);

  router.get('/summary', requireAuth, async (req, res, next) => {
    try {
      const [
        shelters,
        requirements,
        centres,
        inventory,
        deliveries,
        users,
        notifications,
        auditEvents,
      ] = await Promise.all([
        repo.listShelters(),
        repo.listRequirements(),
        repo.listCentres(),
        repo.listInventory(),
        repo.listDeliveries(),
        repo.listUsers(),
        repo.listNotifications(10),
        repo.listAuditEvents(12),
      ]);

      const snapshot = await aiService.buildGroundedSnapshot();
      const recommendations = generateAllocationRecommendations({
        requirements,
        inventory,
        centres,
        volunteers: users.map((u) => toPublicUser(u, req.user)),
      });

      const activeDeliveries = deliveries.filter(
        (d) => d.status !== 'ACKNOWLEDGED' && d.status !== 'CANCELLED'
      );
      const completedDeliveries = deliveries.filter(
        (d) => d.status === 'ACKNOWLEDGED'
      );

      const categoryTotals = snapshot.shortageRisks.map((risk) => ({
        category: risk.category,
        available: risk.totalAvailableStock,
        demandRemaining: risk.totalRemainingDemand,
        netDeficit: risk.netDeficit,
        riskLevel: risk.riskLevel,
      }));

      const totalRequestedAllTime = requirements.reduce(
        (sum, r) => sum + r.quantityRequested,
        0
      );
      const totalFulfilled = requirements.reduce(
        (sum, r) => sum + r.quantityFulfilled,
        0
      );
      const totalReserved = requirements.reduce(
        (sum, r) => sum + r.quantityReserved,
        0
      );

      res.json({
        mode: config.mode,
        simulatedBanner: shelters.some((s) => s.isSimulated),
        kpis: {
          sheltersCount: shelters.length,
          centresCount: centres.length,
          volunteersActive: users.filter(
            (u) => u.role === 'VOLUNTEER' && u.active
          ).length,
          openRequirementsCount: requirements.filter(
            (r) => getRemainingDemand(r) > 0 && r.status !== 'CANCELLED'
          ).length,
          criticalRequirementsCount: requirements.filter(
            (r) =>
              r.urgency === 'CRITICAL' &&
              getRemainingDemand(r) > 0 &&
              r.status !== 'CANCELLED'
          ).length,
          availableInventoryUnits: inventory.reduce(
            (sum, i) => sum + i.availableQuantity,
            0
          ),
          reservedInventoryUnits: inventory.reduce(
            (sum, i) => sum + i.reservedQuantity,
            0
          ),
          distributedInventoryUnits: inventory.reduce(
            (sum, i) => sum + i.distributedQuantity,
            0
          ),
          activeDeliveriesCount: activeDeliveries.length,
          completedDeliveriesCount: completedDeliveries.length,
          fulfillmentRatePct:
            totalRequestedAllTime > 0
              ? Math.round((totalFulfilled / totalRequestedAllTime) * 100)
              : 0,
          allocationCoveragePct:
            totalRequestedAllTime > 0
              ? Math.round(
                  ((totalFulfilled + totalReserved) / totalRequestedAllTime) *
                    100
                )
              : 0,
        },
        categorySupplyVsDemand: categoryTotals,
        shortageRisks: snapshot.shortageRisks,
        topRecommendations: recommendations.slice(0, 5),
        recentNotifications: notifications,
        recentAuditEvents: auditEvents,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
