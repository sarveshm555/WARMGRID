import express, { Router } from 'express';
import { z } from 'zod';
import type { IRepository } from '../db/repository.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { DeliveryService } from '../services/deliveryService.js';
import { notificationService } from '../services/notificationService.js';
import { telemetryService } from '../services/telemetryService.js';

const EvidenceUrlSchema = z.object({
  fileName: z.string().min(1).max(120),
  contentType: z.string().min(3).max(80),
  sizeBytes: z.number().int().positive().max(5 * 1024 * 1024),
});

const RecordEvidenceSchema = z.object({
  objectKey: z.string().min(3).max(200),
  fileName: z.string().min(1).max(120),
  contentType: z.string().min(3).max(80),
  sizeBytes: z.number().int().positive().max(5 * 1024 * 1024),
  url: z.string().min(3).max(2000),
  notes: z.string().max(400).optional(),
});

const AcknowledgeSchema = z.object({
  notes: z.string().max(400).optional(),
});

export function createDeliveriesRouter(repo: IRepository) {
  const router = Router();
  const deliveryService = new DeliveryService(repo);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const { status, shelterId, volunteerId } = req.query as Record<
        string,
        string | undefined
      >;
      let items = await repo.listDeliveries();
      if (status) items = items.filter((d) => d.status === status);
      if (shelterId) items = items.filter((d) => d.shelterId === shelterId);
      if (volunteerId)
        items = items.filter((d) => d.volunteerId === volunteerId);
      res.json({ deliveries: items });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const delivery = await repo.getDeliveryById(req.params.id);
      if (!delivery) {
        return res.status(404).json({
          error: { code: 'DELIVERY_NOT_FOUND', message: 'Delivery not found' },
        });
      }
      return res.json({ delivery });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/:id/pickup',
    requireAuth,
    requireRole('VOLUNTEER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const delivery = await repo.updateDeliveryProgress({
          deliveryId: req.params.id,
          nextStatus: 'PICKED_UP',
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
        });
        res.json({ delivery });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/in-transit',
    requireAuth,
    requireRole('VOLUNTEER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const delivery = await repo.updateDeliveryProgress({
          deliveryId: req.params.id,
          nextStatus: 'IN_TRANSIT',
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
        });
        res.json({ delivery });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/evidence-url',
    requireAuth,
    requireRole('VOLUNTEER', 'ADMIN'),
    validateBody(EvidenceUrlSchema),
    async (req, res, next) => {
      try {
        const target = await deliveryService.createEvidenceUploadTarget({
          deliveryId: req.params.id,
          fileName: req.body.fileName,
          contentType: req.body.contentType,
          sizeBytes: req.body.sizeBytes,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
        });
        res.json(target);
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/:id/evidence-upload',
    requireAuth,
    requireRole('VOLUNTEER', 'ADMIN'),
    express.raw({
      type: ['image/*', 'application/pdf', 'application/octet-stream'],
      limit: '6mb',
    }),
    async (req, res, next) => {
      try {
        const objectKey = String(req.query.key ?? 'evidence.png');
        const contentType = String(
          req.headers['content-type'] ?? 'application/octet-stream'
        ).split(';')[0];
        const buffer = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(
              typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? '')
            );

        const saved = await deliveryService.saveLocalEvidenceBytes({
          deliveryId: req.params.id,
          objectKey,
          contentType,
          data: buffer,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
        });
        res.json(saved);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/:id/evidence-access', requireAuth, async (req, res, next) => {
    try {
      const access = await deliveryService.getEvidenceAccess(req.params.id);
      res.json(access);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/evidence-file', requireAuth, async (req, res, next) => {
    try {
      const key = String(req.query.key ?? '');
      const { filePath } = await deliveryService.readLocalEvidenceBytes(
        req.params.id,
        key
      );
      res.sendFile(filePath);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/simulated-receipt', requireAuth, (_req, res) => {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(`<svg xmlns="http://www.w3.org/2000/svg" width="540" height="300" viewBox="0 0 540 300">
  <rect width="540" height="300" rx="12" fill="#0f172a"/>
  <rect x="20" y="20" width="500" height="260" rx="8" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
  <text x="40" y="58" fill="#38bdf8" font-family="Arial, sans-serif" font-size="14" font-weight="bold">WARMGRID SIMULATED DELIVERY EVIDENCE</text>
  <text x="40" y="95" fill="#f8fafc" font-family="Arial, sans-serif" font-size="20" font-weight="bold">Handover Receipt — 20 Thermal Blankets</text>
  <text x="40" y="130" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="14">Origin: Connaught Civic Relief Hub</text>
  <text x="40" y="156" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="14">Shelter: Rain Basera Yamuna Pushta Shelter</text>
  <text x="40" y="182" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="14">Volunteer: Rohan Verma (Simulated)</text>
  <rect x="40" y="210" width="210" height="38" rx="6" fill="#059669"/>
  <text x="62" y="234" fill="#ffffff" font-family="Arial, sans-serif" font-size="13" font-weight="bold">SHELTER ACKNOWLEDGED</text>
</svg>`);
  });

  router.post(
    '/:id/evidence',
    requireAuth,
    requireRole('VOLUNTEER', 'ADMIN'),
    validateBody(RecordEvidenceSchema),
    async (req, res, next) => {
      try {
        const delivery = await deliveryService.recordEvidenceMetadata({
          deliveryId: req.params.id,
          objectKey: req.body.objectKey,
          fileName: req.body.fileName,
          contentType: req.body.contentType,
          sizeBytes: req.body.sizeBytes,
          url: req.body.url,
          notes: req.body.notes,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
        });
        res.json({ delivery });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/deliver',
    requireAuth,
    requireRole('VOLUNTEER', 'ADMIN'),
    async (req, res, next) => {
      try {
        const delivery = await repo.updateDeliveryProgress({
          deliveryId: req.params.id,
          nextStatus: 'DELIVERED',
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
        });

        await notificationService.dispatchAlert(repo, {
          severity: 'INFO',
          channel: 'SNS',
          title: `Delivery Arrived: ${delivery.quantity} ${delivery.category}`,
          message: `Volunteer ${delivery.volunteerName ?? 'Courier'} marked delivery ${delivery.id} delivered at ${delivery.shelterName}. Ready for shelter acknowledgement.`,
          relatedEntityId: delivery.id,
        });

        res.json({ delivery });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/acknowledge',
    requireAuth,
    requireRole('SHELTER_COORDINATOR', 'ADMIN'),
    validateBody(AcknowledgeSchema),
    async (req, res, next) => {
      try {
        const result = await repo.acknowledgeDeliveryAtomically({
          deliveryId: req.params.id,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          notes: req.body.notes,
        });

        await telemetryService.putMetric(
          'DeliveriesAcknowledged',
          1,
          'Count',
          { Category: result.delivery.category }
        );

        await notificationService.dispatchAlert(repo, {
          severity: 'INFO',
          channel: 'SNS',
          title: `Shelter Receipt Confirmed: ${result.delivery.shelterName}`,
          message: `Confirmed receipt of ${result.delivery.quantity} ${result.delivery.category}. Inventory & requirement counts updated atomically.`,
          relatedEntityId: result.delivery.id,
        });

        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
