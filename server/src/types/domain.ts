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

export type ReservationStatus = 'RESERVED' | 'RELEASED' | 'CONSUMED';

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

export interface GeoLocation {
  city: string;
  address: string;
  latitude: number;
  longitude: number;
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  organizationId?: string;
  phone?: string;
  city: string;
  vehicleType?: string;
  active: boolean;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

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
  location: GeoLocation;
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

export interface AllocationScoreBreakdown {
  urgencyPoints: number;
  proximityPoints: number;
  sufficiencyPoints: number;
  volunteerPoints: number;
  totalScore: number;
  distanceKm: number;
  estimatedTravelMins: number;
  shortfallAfterAllocation: number;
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
  breakdown: AllocationScoreBreakdown;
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
  status: ReservationStatus;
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
  pickupLocation: GeoLocation;
  shelterId: string;
  shelterName: string;
  dropoffLocation: GeoLocation;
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
  actorRole: UserRole | 'SYSTEM';
  action: string;
  entityType:
    | 'USER'
    | 'SHELTER'
    | 'REQUIREMENT'
    | 'CENTRE'
    | 'INVENTORY'
    | 'RESERVATION'
    | 'DELIVERY'
    | 'AI'
    | 'SYSTEM';
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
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

export interface AuthTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  organizationId?: string;
  mode: 'local' | 'cognito';
}
