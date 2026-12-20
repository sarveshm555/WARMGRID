import type { IRepository } from '../db/repository.js';
import { getInitializedRepository } from '../db/index.js';
import { AiIntelligenceService } from '../services/aiService.js';
import { notificationService } from '../services/notificationService.js';
import { telemetryService } from '../services/telemetryService.js';

export interface ShortageScanSummary {
  scannedAt: string;
  severeDeficits: Array<{
    category: string;
    netDeficit: number;
    totalRemainingDemand: number;
    totalAvailableStock: number;
  }>;
  alertCreated: boolean;
  notificationId?: string;
}

export async function runShortageScan(
  repo: IRepository
): Promise<ShortageScanSummary> {
  const ai = new AiIntelligenceService(repo);
  const snapshot = await ai.buildGroundedSnapshot();
  const severeDeficits = snapshot.shortageRisks
    .filter((r) => r.riskLevel === 'SEVERE')
    .map((r) => ({
      category: r.category,
      netDeficit: r.netDeficit,
      totalRemainingDemand: r.totalRemainingDemand,
      totalAvailableStock: r.totalAvailableStock,
    }));

  await telemetryService.putMetric(
    'SevereShortageCategoryCount',
    severeDeficits.length,
    'Count'
  );
  await telemetryService.putMetric(
    'OpenCriticalRequirements',
    snapshot.groundedMetrics.criticalRequirements,
    'Count'
  );

  let alertCreated = false;
  let notificationId: string | undefined;

  if (severeDeficits.length > 0) {
    const summaryText = severeDeficits
      .map((d) => `${d.category} (-${d.netDeficit} units)`)
      .join(', ');
    const notif = await notificationService.dispatchAlert(repo, {
      severity: 'CRITICAL',
      channel: 'EVENTBRIDGE',
      title: `Scheduled Shortage Scan: ${severeDeficits.length} Deficit Category(s)`,
      message: `Shortage monitor detected regional net deficits in ${summaryText}. Trigger donor outreach or inter-centre rebalancing.`,
    });
    alertCreated = true;
    notificationId = notif.id;
  }

  return {
    scannedAt: new Date().toISOString(),
    severeDeficits,
    alertCreated,
    notificationId,
  };
}

/**
 * AWS EventBridge scheduled Lambda entrypoint.
 */
export const handler = async () => {
  const repo = await getInitializedRepository();
  const result = await runShortageScan(repo);
  telemetryService.logInfo('EVENTBRIDGE_SHORTAGE_SCAN', 'Completed scheduled scan', {
    severeCount: result.severeDeficits.length,
    alertCreated: result.alertCreated,
  });
  return result;
};
