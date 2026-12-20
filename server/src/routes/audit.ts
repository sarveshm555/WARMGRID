import { Router } from 'express';
import { config } from '../config/env.js';
import type { IRepository } from '../db/repository.js';
import { requireAuth } from '../middleware/auth.js';
import { telemetryService } from '../services/telemetryService.js';

export function createAuditRouter(repo: IRepository) {
  const router = Router();

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const limit = Math.min(200, Math.max(10, Number(req.query.limit ?? 60)));
      const [auditEvents, notifications] = await Promise.all([
        repo.listAuditEvents(limit),
        repo.listNotifications(30),
      ]);
      res.json({
        auditEvents,
        notifications,
        recentTelemetryLogs: telemetryService.getRecentLogs(25),
        runtimeInfo: {
          mode: config.mode,
          awsRegion: config.awsRegion,
          bedrockEnabled: config.enableBedrockAi,
          bedrockModelId: config.bedrockModelId,
          dynamoTableConfigured: Boolean(config.dynamoTableName),
          s3BucketConfigured: Boolean(config.s3EvidenceBucket),
          cognitoConfigured: Boolean(
            config.cognitoUserPoolId && config.cognitoClientId
          ),
          snsConfigured: Boolean(config.snsAlertsTopicArn),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
