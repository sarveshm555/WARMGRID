import {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';
import { config } from '../config/env.js';
import type { IRepository } from '../db/repository.js';
import { toPublicUser } from '../middleware/auth.js';
import type {
  AllocationRecommendation,
  DeliveryAssignment,
  InventoryBatch,
  Shelter,
  ShelterRequirement,
  SupplyCategory,
} from '../types/domain.js';
import {
  generateAllocationRecommendations,
  getRemainingDemand,
} from './allocationEngine.js';
import { telemetryService } from './telemetryService.js';

export type AiCapability =
  | 'SHELTER_SUMMARY'
  | 'DEMAND_TRENDS'
  | 'ALLOCATION_EXPLANATION'
  | 'OPERATIONAL_BRIEFING'
  | 'SHORTAGE_FORECAST';

export interface ShortageRiskItem {
  category: SupplyCategory;
  totalRemainingDemand: number;
  totalAvailableStock: number;
  netDeficit: number;
  criticalShelterCount: number;
  riskLevel: 'SEVERE' | 'ELEVATED' | 'ADEQUATE';
}

export interface GroundedIntelligenceResponse {
  capability: AiCapability;
  generatedAt: string;
  engineMode: 'amazon-bedrock' | 'deterministic-fallback';
  modelId: string;
  fallbackReason?: string;
  headline: string;
  executiveSummary: string;
  keyFindings: string[];
  recommendedActions: string[];
  shortageRisks: ShortageRiskItem[];
  groundedMetrics: {
    totalShelters: number;
    openRequirements: number;
    criticalRequirements: number;
    totalUnitsRequestedRemaining: number;
    totalUnitsAvailable: number;
    totalUnitsReserved: number;
    totalUnitsDistributed: number;
    activeDeliveries: number;
    topRecommendationScore: number | null;
  };
}

interface GroundedSnapshot {
  shelters: Shelter[];
  requirements: ShelterRequirement[];
  inventory: InventoryBatch[];
  deliveries: DeliveryAssignment[];
  recommendations: AllocationRecommendation[];
  shortageRisks: ShortageRiskItem[];
  groundedMetrics: GroundedIntelligenceResponse['groundedMetrics'];
}

export class AiIntelligenceService {
  private bedrockClient: BedrockRuntimeClient | null = null;

  constructor(private readonly repo: IRepository) {}

  private getBedrockClient(): BedrockRuntimeClient | null {
    if (!config.enableBedrockAi) return null;
    if (!this.bedrockClient) {
      this.bedrockClient = new BedrockRuntimeClient({
        region: config.awsRegion,
      });
    }
    return this.bedrockClient;
  }

  async buildGroundedSnapshot(): Promise<GroundedSnapshot> {
    const [shelters, requirements, inventory, centres, users, deliveries] =
      await Promise.all([
        this.repo.listShelters(),
        this.repo.listRequirements(),
        this.repo.listInventory(),
        this.repo.listCentres(),
        this.repo.listUsers(),
        this.repo.listDeliveries(),
      ]);

    const recommendations = generateAllocationRecommendations({
      requirements,
      inventory,
      centres,
      volunteers: users.map((u) => toPublicUser(u)),
    });

    const openReqs = requirements.filter(
      (r) =>
        r.status !== 'FULFILLED' &&
        r.status !== 'CANCELLED' &&
        getRemainingDemand(r) > 0
    );

    const categories: SupplyCategory[] = [
      'BLANKETS',
      'JACKETS',
      'THERMALS',
      'SLEEPING_BAGS',
      'GLOVES_CAPS',
      'HEATERS',
      'HYGIENE_KITS',
    ];

    const shortageRisks: ShortageRiskItem[] = categories
      .map((cat) => {
        const catReqs = openReqs.filter((r) => r.category === cat);
        const totalRemainingDemand = catReqs.reduce(
          (sum, r) => sum + getRemainingDemand(r),
          0
        );
        const totalAvailableStock = inventory
          .filter((b) => b.category === cat)
          .reduce((sum, b) => sum + b.availableQuantity, 0);
        const netDeficit = Math.max(
          0,
          totalRemainingDemand - totalAvailableStock
        );
        const criticalShelterCount = catReqs.filter(
          (r) => r.urgency === 'CRITICAL'
        ).length;
        const riskLevel: ShortageRiskItem['riskLevel'] =
          netDeficit > 0
            ? 'SEVERE'
            : totalRemainingDemand > 0 &&
                totalAvailableStock < totalRemainingDemand * 1.25
              ? 'ELEVATED'
              : 'ADEQUATE';

        return {
          category: cat,
          totalRemainingDemand,
          totalAvailableStock,
          netDeficit,
          criticalShelterCount,
          riskLevel,
        };
      })
      .filter((item) => item.totalRemainingDemand > 0 || item.totalAvailableStock > 0)
      .sort((a, b) => b.netDeficit - a.netDeficit);

    const groundedMetrics: GroundedIntelligenceResponse['groundedMetrics'] = {
      totalShelters: shelters.length,
      openRequirements: openReqs.length,
      criticalRequirements: openReqs.filter((r) => r.urgency === 'CRITICAL')
        .length,
      totalUnitsRequestedRemaining: openReqs.reduce(
        (sum, r) => sum + getRemainingDemand(r),
        0
      ),
      totalUnitsAvailable: inventory.reduce(
        (sum, b) => sum + b.availableQuantity,
        0
      ),
      totalUnitsReserved: inventory.reduce(
        (sum, b) => sum + b.reservedQuantity,
        0
      ),
      totalUnitsDistributed: inventory.reduce(
        (sum, b) => sum + b.distributedQuantity,
        0
      ),
      activeDeliveries: deliveries.filter(
        (d) => d.status !== 'ACKNOWLEDGED' && d.status !== 'CANCELLED'
      ).length,
      topRecommendationScore: recommendations[0]?.breakdown.totalScore ?? null,
    };

    return {
      shelters,
      requirements,
      inventory,
      deliveries,
      recommendations,
      shortageRisks,
      groundedMetrics,
    };
  }

  async generateInsight(
    capability: AiCapability,
    customQuestion?: string
  ): Promise<GroundedIntelligenceResponse> {
    const snapshot = await this.buildGroundedSnapshot();
    const deterministic = this.buildDeterministicResponse(
      capability,
      snapshot,
      customQuestion
    );

    const bedrock = this.getBedrockClient();
    if (!bedrock) {
      return deterministic;
    }

    try {
      const compactContext = {
        metrics: snapshot.groundedMetrics,
        shortageRisks: snapshot.shortageRisks,
        openRequirements: snapshot.requirements
          .filter((r) => getRemainingDemand(r) > 0)
          .slice(0, 12)
          .map((r) => ({
            id: r.id,
            shelter: r.shelterName,
            city: r.location.city,
            category: r.category,
            remaining: getRemainingDemand(r),
            urgency: r.urgency,
            status: r.status,
          })),
        topRecommendations: snapshot.recommendations.slice(0, 6).map((rec) => ({
          shelter: rec.shelterName,
          centre: rec.centreName,
          category: rec.category,
          recommendedQty: rec.recommendedQuantity,
          score: rec.breakdown.totalScore,
          priority: rec.priority,
          distanceKm: rec.breakdown.distanceKm,
        })),
      };

      const promptText =
        `Capability: ${capability}\n` +
        (customQuestion ? `Coordinator Question: ${customQuestion}\n` : '') +
        `Database Snapshot (strict source of truth):\n${JSON.stringify(compactContext, null, 2)}\n\n` +
        `Respond ONLY with valid JSON matching keys: headline (string), executiveSummary (string), keyFindings (string[] max 4), recommendedActions (string[] max 4). ` +
        `Never invent any quantity, shelter name, or inventory batch not present in the snapshot.`;

      const command = new ConverseCommand({
        modelId: config.bedrockModelId,
        system: [
          {
            text: 'You are WARMGRID Winter Relief Intelligence. Summarize operations strictly from the provided database JSON. Never fabricate quantities or allocate stock directly.',
          },
        ],
        messages: [
          {
            role: 'user',
            content: [{ text: promptText }],
          },
        ],
        inferenceConfig: {
          maxTokens: 700,
          temperature: 0.2,
        },
      });

      const response = await bedrock.send(command);
      const rawText =
        response.output?.message?.content
          ?.map((block) => ('text' in block ? block.text : ''))
          .join('') ?? '';

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as {
          headline?: string;
          executiveSummary?: string;
          keyFindings?: string[];
          recommendedActions?: string[];
        };
        if (parsed.headline && parsed.executiveSummary) {
          return {
            ...deterministic,
            engineMode: 'amazon-bedrock',
            modelId: config.bedrockModelId,
            fallbackReason: undefined,
            headline: parsed.headline,
            executiveSummary: parsed.executiveSummary,
            keyFindings:
              Array.isArray(parsed.keyFindings) && parsed.keyFindings.length > 0
                ? parsed.keyFindings
                : deterministic.keyFindings,
            recommendedActions:
              Array.isArray(parsed.recommendedActions) &&
              parsed.recommendedActions.length > 0
                ? parsed.recommendedActions
                : deterministic.recommendedActions,
          };
        }
      }
      return {
        ...deterministic,
        fallbackReason: 'Bedrock output could not be parsed cleanly; served deterministic grounded output.',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      telemetryService.logWarn('BEDROCK_FALLBACK_ACTIVE', msg, { capability });
      return {
        ...deterministic,
        fallbackReason: `Bedrock unavailable (${msg}); deterministic DB-grounded intelligence active.`,
      };
    }
  }

  private buildDeterministicResponse(
    capability: AiCapability,
    snapshot: GroundedSnapshot,
    customQuestion?: string
  ): GroundedIntelligenceResponse {
    const m = snapshot.groundedMetrics;
    const severe = snapshot.shortageRisks.filter((s) => s.riskLevel === 'SEVERE');
    const topRec = snapshot.recommendations[0];
    const openReqs = snapshot.requirements.filter((r) => getRemainingDemand(r) > 0);
    const critReqs = openReqs.filter((r) => r.urgency === 'CRITICAL');

    let headline = 'Operational Winter Relief Intelligence Brief';
    let executiveSummary = '';
    const keyFindings: string[] = [];
    const recommendedActions: string[] = [];

    if (capability === 'SHELTER_SUMMARY') {
      headline = `${m.openRequirements} Active Shelter Requests Across ${m.totalShelters} Registered Shelters`;
      executiveSummary =
        `Across ${m.totalShelters} shelters, ${m.openRequirements} supply requests remain open (${m.criticalRequirements} marked CRITICAL), ` +
        `totaling ${m.totalUnitsRequestedRemaining} remaining winter-relief units needed against ${m.totalUnitsAvailable} available units in collection hubs.`;
      for (const req of critReqs.slice(0, 3)) {
        keyFindings.push(
          `${req.shelterName} (${req.location.city}) urgently needs ${getRemainingDemand(req)} ${req.category} [${req.urgency}].`
        );
      }
      if (keyFindings.length === 0 && openReqs.length > 0) {
        keyFindings.push(
          `Top open demand: ${openReqs[0].shelterName} needs ${getRemainingDemand(openReqs[0])} ${openReqs[0].category}.`
        );
      }
      if (topRec) {
        recommendedActions.push(
          `Prioritize ${topRec.priority} dispatch of ${topRec.recommendedQuantity} ${topRec.itemName} from ${topRec.centreName} to ${topRec.shelterName} (Score ${topRec.breakdown.totalScore}/100).`
        );
      }
    } else if (capability === 'DEMAND_TRENDS') {
      const byCity = new Map<string, number>();
      for (const r of openReqs) {
        byCity.set(
          r.location.city,
          (byCity.get(r.location.city) ?? 0) + getRemainingDemand(r)
        );
      }
      const sortedCities = [...byCity.entries()].sort((a, b) => b[1] - a[1]);
      headline = `Demand Concentration & Category Deficit Trends`;
      executiveSummary =
        sortedCities.length > 0
          ? `Highest unfilled demand is concentrated in ${sortedCities[0][0]} (${sortedCities[0][1]} units). ` +
            `${severe.length} supply categories currently show net regional deficits requiring replenishment drives.`
          : 'All registered shelter demands are currently fulfilled or allocated.';
      for (const [city, qty] of sortedCities.slice(0, 3)) {
        keyFindings.push(`${city}: ${qty} remaining units requested across active shelters.`);
      }
      for (const risk of snapshot.shortageRisks.slice(0, 2)) {
        recommendedActions.push(
          `${risk.category}: Demand ${risk.totalRemainingDemand} vs. Available ${risk.totalAvailableStock} (${risk.riskLevel} risk).`
        );
      }
    } else if (capability === 'ALLOCATION_EXPLANATION') {
      headline = topRec
        ? `Top Deterministic Match: ${topRec.recommendedQuantity} ${topRec.category} -> ${topRec.shelterName} (${topRec.breakdown.totalScore}/100)`
        : 'No Pending Allocation Matches Available';
      executiveSummary = topRec
        ? `${topRec.explanation} All recommendations are strictly bounded by verified DynamoDB/repository inventory counts and protected by atomic conditional locks.`
        : 'Either all shelter requirements are covered or matching inventory categories currently hold zero available stock.';
      for (const rec of snapshot.recommendations.slice(0, 3)) {
        keyFindings.push(
          `${rec.priority} (${rec.breakdown.totalScore}/100): ${rec.centreName} -> ${rec.shelterName} | ${rec.recommendedQuantity} ${rec.category} | ${rec.breakdown.distanceKm} km.`
        );
      }
      recommendedActions.push(
        'Execute atomic reservation from the Resource Allocation workbench to lock stock and publish a volunteer assignment.'
      );
    } else if (capability === 'SHORTAGE_FORECAST') {
      headline =
        severe.length > 0
          ? `Shortage Alert: ${severe.length} Categories Face Net Supply Deficits`
          : 'Supply Coverage Stable Across Active Categories';
      executiveSummary =
        severe.length > 0
          ? `Critical cold-wave gap detected in ${severe.map((s) => `${s.category} (-${s.netDeficit} units)`).join(', ')}. ` +
            `Immediate collection drives or inter-hub transfers are recommended before evening temperature drops.`
          : `Current inventory (${m.totalUnitsAvailable} available units) covers open demand (${m.totalUnitsRequestedRemaining} units), though buffer margins should be monitored.`;
      for (const s of snapshot.shortageRisks.slice(0, 4)) {
        keyFindings.push(
          `${s.category}: ${s.totalAvailableStock} available vs ${s.totalRemainingDemand} requested -> ${s.netDeficit > 0 ? `deficit of ${s.netDeficit}` : 'covered'} (${s.riskLevel}).`
        );
      }
      if (severe.length > 0) {
        recommendedActions.push(
          `Trigger urgent donor intake campaign for ${severe.map((s) => s.category).join(', ')} and publish SNS alert to collection managers.`
        );
      }
    } else {
      // OPERATIONAL_BRIEFING or custom question
      headline = customQuestion
        ? `Grounded Analysis: ${customQuestion.slice(0, 72)}`
        : 'WARMGRID Operational Shift Briefing';
      executiveSummary =
        `Network Snapshot: ${m.totalUnitsAvailable} available, ${m.totalUnitsReserved} reserved in transit, ` +
        `and ${m.totalUnitsDistributed} verified delivered units. ${m.activeDeliveries} active volunteer deliveries are underway.`;
      keyFindings.push(
        `Open Demand: ${m.openRequirements} requirements (${m.criticalRequirements} CRITICAL) totaling ${m.totalUnitsRequestedRemaining} units.`,
        `Shortage Watch: ${severe.length} severe category deficits identified across active hubs.`
      );
      if (topRec) {
        keyFindings.push(
          `Highest-priority dispatch: ${topRec.recommendedQuantity} ${topRec.category} to ${topRec.shelterName} (${topRec.breakdown.totalScore}/100).`
        );
      }
      recommendedActions.push(
        'Dispatch unassigned reserved deliveries to verified volunteers and review pending shelter delivery acknowledgements.'
      );
    }

    if (recommendedActions.length === 0) {
      recommendedActions.push(
        'Continue monitoring incoming shelter requirements and run scheduled EventBridge shortage checks.'
      );
    }

    return {
      capability,
      generatedAt: new Date().toISOString(),
      engineMode: 'deterministic-fallback',
      modelId: config.enableBedrockAi
        ? config.bedrockModelId
        : 'warmgrid-deterministic-grounded-v1',
      fallbackReason: config.enableBedrockAi
        ? undefined
        : 'ENABLE_BEDROCK_AI=false (Local/Offline deterministic grounded mode active)',
      headline,
      executiveSummary,
      keyFindings,
      recommendedActions,
      shortageRisks: snapshot.shortageRisks,
      groundedMetrics: m,
    };
  }
}
