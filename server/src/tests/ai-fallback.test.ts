import { describe, expect, it } from 'vitest';
import { LocalRepository } from '../db/localRepository.js';
import { buildSimulatedDemoSnapshot } from '../db/seed.js';
import { runShortageScan } from '../jobs/shortageMonitor.js';
import { AiIntelligenceService } from '../services/aiService.js';

describe('AI Intelligence Grounding, Fallback & Shortage Monitor', () => {
  it('generates grounded responses across all 5 capabilities without hallucinating quantities', async () => {
    const repo = new LocalRepository({ persistToDisk: false });
    await repo.init();
    await repo.resetAndSeed(buildSimulatedDemoSnapshot());

    const ai = new AiIntelligenceService(repo);
    const capabilities = [
      'SHELTER_SUMMARY',
      'DEMAND_TRENDS',
      'ALLOCATION_EXPLANATION',
      'OPERATIONAL_BRIEFING',
      'SHORTAGE_FORECAST',
    ] as const;

    for (const cap of capabilities) {
      const res = await ai.generateInsight(cap);
      expect(res.capability).toBe(cap);
      expect(res.engineMode).toBe('deterministic-fallback');
      expect(res.groundedMetrics.totalShelters).toBe(4);
      expect(res.headline.length).toBeGreaterThan(5);
      expect(res.executiveSummary.length).toBeGreaterThan(20);
      expect(res.keyFindings.length).toBeGreaterThan(0);
    }

    const shortageRes = await ai.generateInsight('SHORTAGE_FORECAST');
    const sleepingBagsRisk = shortageRes.shortageRisks.find(
      (s) => s.category === 'SLEEPING_BAGS'
    );
    expect(sleepingBagsRisk).toBeDefined();
    expect(sleepingBagsRisk?.riskLevel).toBe('SEVERE');
    expect(sleepingBagsRisk?.netDeficit).toBe(22); // 40 requested - 18 available
  });

  it('executes EventBridge shortage scan and creates operational notification', async () => {
    const repo = new LocalRepository({ persistToDisk: false });
    await repo.init();
    await repo.resetAndSeed(buildSimulatedDemoSnapshot());

    const scan = await runShortageScan(repo);
    expect(scan.alertCreated).toBe(true);
    expect(scan.severeDeficits.length).toBeGreaterThan(0);
    const notifications = await repo.listNotifications(10);
    expect(notifications.some((n) => n.id === scan.notificationId)).toBe(true);
  });
});
