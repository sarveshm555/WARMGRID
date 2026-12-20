import type {
  AllocationRecommendation,
  AllocationScoreBreakdown,
  CollectionCentre,
  InventoryBatch,
  ItemCondition,
  PriorityClass,
  PublicUser,
  ShelterRequirement,
  UrgencyLevel,
} from '../types/domain.js';

const URGENCY_POINTS: Record<UrgencyLevel, number> = {
  CRITICAL: 40,
  HIGH: 30,
  MEDIUM: 18,
  LOW: 8,
};

const CONDITION_BONUS: Record<ItemCondition, number> = {
  NEW: 5,
  EXCELLENT: 4,
  GOOD: 3,
  FAIR: 1.5,
};

/**
 * Compute great-circle Haversine distance in kilometers between two lat/lng coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function classifyPriority(totalScore: number): PriorityClass {
  if (totalScore >= 78) return 'P1_IMMEDIATE';
  if (totalScore >= 58) return 'P2_HIGH';
  if (totalScore >= 38) return 'P3_STANDARD';
  return 'P4_DEFERRED';
}

export function getRemainingDemand(req: ShelterRequirement): number {
  return Math.max(
    0,
    req.quantityRequested - req.quantityFulfilled - req.quantityReserved
  );
}

/**
 * Deterministic multi-factor resource allocation engine (Module E).
 * Strictly pure and database-grounded; never invents inventory or mutates state.
 */
export function generateAllocationRecommendations(input: {
  requirements: ShelterRequirement[];
  inventory: InventoryBatch[];
  centres: CollectionCentre[];
  volunteers: PublicUser[];
  filterCategory?: string;
  filterRequirementId?: string;
}): AllocationRecommendation[] {
  const centreMap = new Map(input.centres.map((c) => [c.id, c]));
  const activeVolunteers = input.volunteers.filter(
    (v) => v.role === 'VOLUNTEER' && v.active
  );

  const openRequirements = input.requirements.filter((req) => {
    if (req.status === 'CANCELLED' || req.status === 'FULFILLED') return false;
    if (input.filterRequirementId && req.id !== input.filterRequirementId) {
      return false;
    }
    if (input.filterCategory && req.category !== input.filterCategory) {
      return false;
    }
    return getRemainingDemand(req) > 0;
  });

  const recommendations: AllocationRecommendation[] = [];

  for (const req of openRequirements) {
    const remainingDemand = getRemainingDemand(req);
    const matchingBatches = input.inventory.filter(
      (batch) =>
        batch.category === req.category && batch.availableQuantity > 0
    );

    for (const batch of matchingBatches) {
      const centre = centreMap.get(batch.centreId);
      const distanceKm = centre
        ? haversineDistanceKm(
            centre.latitude,
            centre.longitude,
            req.location.latitude,
            req.location.longitude
          )
        : 25;

      const urgencyPoints = URGENCY_POINTS[req.urgency];
      const proximityPoints =
        distanceKm <= 5
          ? 25
          : Math.max(
              2,
              Math.round(25 * Math.exp(-distanceKm / 28) * 10) / 10
            );

      const fillRatio = Math.min(1, batch.availableQuantity / remainingDemand);
      const sufficiencyPoints =
        Math.round((fillRatio * 15 + CONDITION_BONUS[batch.condition]) * 10) /
        10;

      const sameCityVolunteers = activeVolunteers.filter(
        (v) =>
          v.city.toLowerCase() === (centre?.city ?? '').toLowerCase() ||
          v.city.toLowerCase() === req.location.city.toLowerCase()
      ).length;
      const volunteerPoints =
        sameCityVolunteers >= 2 ? 15 : sameCityVolunteers === 1 ? 10 : 4;

      const totalScore =
        Math.round(
          (urgencyPoints +
            proximityPoints +
            sufficiencyPoints +
            volunteerPoints) *
            10
        ) / 10;

      const recommendedQuantity = Math.min(
        remainingDemand,
        batch.availableQuantity
      );
      const shortfallAfterAllocation = Math.max(
        0,
        remainingDemand - recommendedQuantity
      );
      const estimatedTravelMins = Math.max(
        12,
        Math.round((distanceKm / 28) * 60 + 10)
      );

      const breakdown: AllocationScoreBreakdown = {
        urgencyPoints,
        proximityPoints,
        sufficiencyPoints,
        volunteerPoints,
        totalScore,
        distanceKm,
        estimatedTravelMins,
        shortfallAfterAllocation,
      };

      const priority = classifyPriority(totalScore);
      const explanation = buildExplanation({
        req,
        batch,
        recommendedQuantity,
        remainingDemand,
        breakdown,
        priority,
        sameCityVolunteers,
      });

      recommendations.push({
        recommendationId: `rec-${req.id}-${batch.id}`,
        requirementId: req.id,
        shelterId: req.shelterId,
        shelterName: req.shelterName,
        inventoryId: batch.id,
        centreId: batch.centreId,
        centreName: batch.centreName,
        category: req.category,
        itemName: batch.itemName,
        condition: batch.condition,
        urgency: req.urgency,
        remainingDemand,
        availableStock: batch.availableQuantity,
        recommendedQuantity,
        priority,
        breakdown,
        explanation,
        inventoryVersion: batch.version,
        requirementVersion: req.version,
      });
    }
  }

  return recommendations.sort(
    (a, b) => b.breakdown.totalScore - a.breakdown.totalScore
  );
}

function buildExplanation(params: {
  req: ShelterRequirement;
  batch: InventoryBatch;
  recommendedQuantity: number;
  remainingDemand: number;
  breakdown: AllocationScoreBreakdown;
  priority: PriorityClass;
  sameCityVolunteers: number;
}): string {
  const {
    req,
    batch,
    recommendedQuantity,
    remainingDemand,
    breakdown,
    priority,
    sameCityVolunteers,
  } = params;
  const coveragePct = Math.round((recommendedQuantity / remainingDemand) * 100);
  return (
    `[${priority}] Dispatch ${recommendedQuantity} ${batch.itemName} (${batch.condition}) ` +
    `from ${batch.centreName} to ${req.shelterName} (${breakdown.distanceKm} km, ~${breakdown.estimatedTravelMins} min). ` +
    `Covers ${coveragePct}% of remaining ${req.urgency.toLowerCase()} demand (${remainingDemand} units); ` +
    `${sameCityVolunteers} active local volunteer(s) available. ` +
    `Score ${breakdown.totalScore}/100 = Urgency ${breakdown.urgencyPoints} + Proximity ${breakdown.proximityPoints} + Supply ${breakdown.sufficiencyPoints} + Readiness ${breakdown.volunteerPoints}.`
  );
}
