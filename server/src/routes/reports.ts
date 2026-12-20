import { Router } from 'express';
import type { IRepository } from '../db/repository.js';
import { requireAuth } from '../middleware/auth.js';
import { AiIntelligenceService } from '../services/aiService.js';
import { getRemainingDemand } from '../services/allocationEngine.js';

export function createReportsRouter(repo: IRepository) {
  const router = Router();
  const aiService = new AiIntelligenceService(repo);

  router.get('/overview', requireAuth, async (_req, res, next) => {
    try {
      const [shelters, requirements, inventory, centres, deliveries, reservations] =
        await Promise.all([
          repo.listShelters(),
          repo.listRequirements(),
          repo.listInventory(),
          repo.listCentres(),
          repo.listDeliveries(),
          repo.listReservations(),
        ]);

      const snapshot = await aiService.buildGroundedSnapshot();

      const urgencyCounts = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map(
        (urgency) => {
          const matching = requirements.filter((r) => r.urgency === urgency);
          return {
            urgency,
            requests: matching.length,
            unitsRequested: matching.reduce(
              (s, r) => s + r.quantityRequested,
              0
            ),
            unitsRemaining: matching.reduce(
              (s, r) => s + getRemainingDemand(r),
              0
            ),
          };
        }
      );

      const shelterFulfillment = shelters.map((shelter) => {
        const shelterReqs = requirements.filter(
          (r) => r.shelterId === shelter.id
        );
        const requested = shelterReqs.reduce(
          (s, r) => s + r.quantityRequested,
          0
        );
        const reserved = shelterReqs.reduce(
          (s, r) => s + r.quantityReserved,
          0
        );
        const fulfilled = shelterReqs.reduce(
          (s, r) => s + r.quantityFulfilled,
          0
        );
        const remaining = shelterReqs.reduce(
          (s, r) => s + getRemainingDemand(r),
          0
        );
        return {
          shelterId: shelter.id,
          shelterName: shelter.name,
          city: shelter.city,
          requested,
          reserved,
          fulfilled,
          remaining,
          fulfillmentPct:
            requested > 0 ? Math.round((fulfilled / requested) * 100) : 100,
        };
      });

      const centreUtilization = centres.map((centre) => {
        const batches = inventory.filter((b) => b.centreId === centre.id);
        return {
          centreId: centre.id,
          centreName: centre.name,
          city: centre.city,
          available: batches.reduce((s, b) => s + b.availableQuantity, 0),
          reserved: batches.reduce((s, b) => s + b.reservedQuantity, 0),
          distributed: batches.reduce((s, b) => s + b.distributedQuantity, 0),
          total: batches.reduce((s, b) => s + b.totalQuantity, 0),
        };
      });

      const deliveryLifecycle = [
        'AVAILABLE',
        'ASSIGNED',
        'PICKED_UP',
        'IN_TRANSIT',
        'DELIVERED',
        'ACKNOWLEDGED',
      ].map((status) => ({
        status,
        count: deliveries.filter((d) => d.status === status).length,
        units: deliveries
          .filter((d) => d.status === status)
          .reduce((s, d) => s + d.quantity, 0),
      }));

      res.json({
        generatedAt: new Date().toISOString(),
        shortageRisks: snapshot.shortageRisks,
        urgencyCounts,
        shelterFulfillment,
        centreUtilization,
        deliveryLifecycle,
        totals: {
          reservationsCount: reservations.length,
          deliveriesCount: deliveries.length,
          acknowledgedDeliveries: deliveries.filter(
            (d) => d.status === 'ACKNOWLEDGED'
          ).length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
