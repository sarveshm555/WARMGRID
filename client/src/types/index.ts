export type UserRole =
  | 'ADMIN'
  | 'SHELTER_COORDINATOR'
  | 'COLLECTION_MANAGER'
  | 'VOLUNTEER';

export type SupplyCategory =
  | 'BLANKETS'
  | 'JACKETS'
  | 'THERMALS'
  | 'SLEEPING_BAGS'
  | 'GLOVES_CAPS'
  | 'HEATERS'
  | 'HYGIENE_KITS';

export type UrgencyLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type ItemCondition = 'NEW' | 'EXCELLENT' | 'GOOD' | 'FAIR';
export type RequirementStatus =
  | 'OPEN'
  | 'PARTIALLY_ALLOCATED'
  | 'ALLOCATED'
  | 'IN_TRANSIT'
  | 'FULFILLED'
  | 'CANCELLED';

export type DeliveryStatus =
  | 'AVAILABLE'
  | 'ASSIGNED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'ACKNOWLEDGED'
  | 'CANCELLED';

export type PriorityClass =
  | 'P1_IMMEDIATE'
  | 'P2_HIGH'
  | 'P3_STANDARD'
  | 'P4_DEFERRED';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organizationId?: string;
  phoneMasked?: string;
  city: string;
  vehicleType?: string;
  active: boolean;
  isSimulated: boolean;
  createdAt: string;
}

export interface Shelter {
  id: string;
  name: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  capacity: number;
  currentOccupancy: number;
  contactName: string;
  coordinatorUserId: string;
  verified: boolean;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShelterRequirement {
  id: string;
  shelterId: string;
  shelterName: string;
  category: SupplyCategory;
  quantityRequested: number;
  quantityReserved: number;
  quantityFulfilled: number;
  urgency: UrgencyLevel;
  location: {
    city: string;
    address: string;
    latitude: number;
    longitude: number;
  };
  notes?: string;
  status: RequirementStatus;
  version: number;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionCentre {
  id: string;
  name: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  managerUserId: string;
  operatingHours: string;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryBatch {
  id: string;
  centreId: string;
  centreName: string;
  category: SupplyCategory;
  itemName: string;
  condition: ItemCondition;
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  distributedQuantity: number;
  unitWeightKg: number;
  donorLabel: string;
  version: number;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AllocationRecommendation {
  recommendationId: string;
  requirementId: string;
  shelterId: string;
  shelterName: string;
  inventoryId: string;
  centreId: string;
  centreName: string;
  category: SupplyCategory;
  itemName: string;
  condition: ItemCondition;
  urgency: UrgencyLevel;
  remainingDemand: number;
  availableStock: number;
  recommendedQuantity: number;
  priority: PriorityClass;
  breakdown: {
    urgencyPoints: number;
    proximityPoints: number;
    sufficiencyPoints: number;
    volunteerPoints: number;
    totalScore: number;
    distanceKm: number;
    estimatedTravelMins: number;
    shortfallAfterAllocation: number;
  };
  explanation: string;
  inventoryVersion: number;
  requirementVersion: number;
}

export interface Reservation {
  id: string;
  inventoryId: string;
  centreId: string;
  centreName: string;
  shelterId: string;
  shelterName: string;
  requirementId: string;
  category: SupplyCategory;
  quantity: number;
  status: 'RESERVED' | 'RELEASED' | 'CONSUMED';
  allocationScore: number;
  allocationExplanation: string;
  createdByUserId: string;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryEvidence {
  key: string;
  url: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedByUserId: string;
  notes?: string;
}

export interface DeliveryAssignment {
  id: string;
  reservationId: string;
  inventoryId: string;
  centreId: string;
  centreName: string;
  pickupLocation: {
    city: string;
    address: string;
    latitude: number;
    longitude: number;
  };
  shelterId: string;
  shelterName: string;
  dropoffLocation: {
    city: string;
    address: string;
    latitude: number;
    longitude: number;
  };
  requirementId: string;
  category: SupplyCategory;
  quantity: number;
  urgency: UrgencyLevel;
  distanceKm: number;
  volunteerId: string | null;
  volunteerName: string | null;
  status: DeliveryStatus;
  pickupConfirmedAt: string | null;
  inTransitAt: string | null;
  deliveredAt: string | null;
  acknowledgedAt: string | null;
  acknowledgedByUserId: string | null;
  acknowledgementNotes?: string;
  evidence: DeliveryEvidence | null;
  version: number;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  actorUserId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface OperationalNotification {
  id: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  channel: 'SNS' | 'EVENTBRIDGE' | 'SYSTEM';
  title: string;
  message: string;
  relatedEntityId?: string;
  publishedToAwsSns: boolean;
  createdAt: string;
}

export interface ShortageRiskItem {
  category: SupplyCategory;
  totalRemainingDemand: number;
  totalAvailableStock: number;
  netDeficit: number;
  criticalShelterCount: number;
  riskLevel: 'SEVERE' | 'ELEVATED' | 'ADEQUATE';
}

export interface AiInsightResponse {
  capability: string;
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
