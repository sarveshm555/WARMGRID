import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { IRepository } from '../db/repository.js';
import { runShortageScan } from '../jobs/shortageMonitor.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  AiIntelligenceService,
  type AiCapability,
} from '../services/aiService.js';

const AiRequestSchema = z.object({
  capability: z
    .enum([
      'SHELTER_SUMMARY',
      'DEMAND_TRENDS',
      'ALLOCATION_EXPLANATION',
      'OPERATIONAL_BRIEFING',
      'SHORTAGE_FORECAST',
    ])
    .default('OPERATIONAL_BRIEFING'),
  question: z.string().max(400).optional(),
});

export function createAiRouter(repo: IRepository) {
  const router = Router();
  const aiService = new AiIntelligenceService(repo);

  router.post(
    '/insights',
    requireAuth,
    validateBody(AiRequestSchema),
    async (req, res, next) => {
      try {
        const result = await aiService.generateInsight(
          req.body.capability as AiCapability,
          req.body.question
        );

        await repo.addAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorUserId: req.user!.sub,
          actorRole: req.user!.role,
          action: 'AI_INSIGHT_GENERATED',
          entityType: 'AI',
          entityId: result.capability,
          summary: `Generated ${result.capability} via ${result.engineMode}`,
          createdAt: new Date().toISOString(),
        });

        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/shortage-scan',
    requireAuth,
    requireRole('ADMIN', 'COLLECTION_MANAGER', 'SHELTER_COORDINATOR'),
    async (_req, res, next) => {
      try {
        const summary = await runShortageScan(repo);
        res.json(summary);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
