import type {
  AuditEvent,
  CollectionCentre,
  DeliveryAssignment,
  DeliveryEvidence,
  InventoryBatch,
  ItemCondition,
  OperationalNotification,
  RequirementStatus,
  Reservation,
  Shelter,
  ShelterRequirement,
  UrgencyLevel,
  UserRecord,
  UserRole,
} from '../types/domain.js';

export interface ReserveInventoryInput {
  inventoryId: string;
  requirementId: string;
  quantity: number;
  expectedInventoryVersion?: number;
  expectedRequirementVersion?: number;
  allocationScore: number;
  allocationExplanation: string;
  actorUserId: string;
  actorRole: UserRole;
  assignVolunteerId?: string;
  assignVolunteerName?: string;
}

export interface ReserveInventoryResult {
  reservation: Reservation;
  delivery: DeliveryAssignment;
  inventory: InventoryBatch;
  requirement: ShelterRequirement;
}

export interface AcknowledgeDeliveryResult {
  delivery: DeliveryAssignment;
  reservation: Reservation;
  inventory: InventoryBatch;
  requirement: ShelterRequirement;
}

export interface SeedSnapshot {
  users: UserRecord[];
  shelters: Shelter[];
  requirements: ShelterRequirement[];
  centres: CollectionCentre[];
  inventory: InventoryBatch[];
  reservations: Reservation[];
  deliveries: DeliveryAssignment[];
  auditEvents: AuditEvent[];
  notifications: OperationalNotification[];
}

export interface IRepository {
  init(): Promise<void>;
  hasData(): Promise<boolean>;
  resetAndSeed(snapshot: SeedSnapshot): Promise<void>;

  createUser(user: UserRecord): Promise<UserRecord>;
  getUserById(id: string): Promise<UserRecord | null>;
  getUserByEmail(email: string): Promise<UserRecord | null>;
  listUsers(): Promise<UserRecord[]>;
  updateUser(
    id: string,
    patch: Partial<
      Pick<
        UserRecord,
        'name' | 'city' | 'phone' | 'vehicleType' | 'active' | 'organizationId'
      >
    >
  ): Promise<UserRecord>;

  createShelter(shelter: Shelter): Promise<Shelter>;
  getShelterById(id: string): Promise<Shelter | null>;
  listShelters(): Promise<Shelter[]>;

  createRequirement(req: ShelterRequirement): Promise<ShelterRequirement>;
  getRequirementById(id: string): Promise<ShelterRequirement | null>;
  listRequirements(): Promise<ShelterRequirement[]>;
  updateRequirement(
    id: string,
    patch: {
      quantityRequested?: number;
      urgency?: UrgencyLevel;
      notes?: string;
      status?: RequirementStatus;
    }
  ): Promise<ShelterRequirement>;

  createCentre(centre: CollectionCentre): Promise<CollectionCentre>;
  getCentreById(id: string): Promise<CollectionCentre | null>;
  listCentres(): Promise<CollectionCentre[]>;

  createInventoryBatch(batch: InventoryBatch): Promise<InventoryBatch>;
  getInventoryById(id: string): Promise<InventoryBatch | null>;
  listInventory(): Promise<InventoryBatch[]>;
  updateInventoryStock(
    id: string,
    input: {
      deltaAvailable?: number;
      condition?: ItemCondition;
      itemName?: string;
      expectedVersion?: number;
    }
  ): Promise<InventoryBatch>;

  reserveInventoryAtomically(
    input: ReserveInventoryInput
  ): Promise<ReserveInventoryResult>;

  claimDeliveryAtomically(input: {
    deliveryId: string;
    volunteerId: string;
    volunteerName: string;
    expectedVersion?: number;
  }): Promise<DeliveryAssignment>;

  updateDeliveryProgress(input: {
    deliveryId: string;
    nextStatus: 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED';
    actorUserId: string;
    actorRole: UserRole;
    evidence?: DeliveryEvidence;
  }): Promise<DeliveryAssignment>;

  attachDeliveryEvidence(input: {
    deliveryId: string;
    evidence: DeliveryEvidence;
    actorUserId: string;
    actorRole: UserRole;
  }): Promise<DeliveryAssignment>;

  acknowledgeDeliveryAtomically(input: {
    deliveryId: string;
    actorUserId: string;
    actorRole: UserRole;
    notes?: string;
  }): Promise<AcknowledgeDeliveryResult>;

  listReservations(): Promise<Reservation[]>;
  getDeliveryById(id: string): Promise<DeliveryAssignment | null>;
  listDeliveries(): Promise<DeliveryAssignment[]>;

  addAuditEvent(event: AuditEvent): Promise<void>;
  listAuditEvents(limit?: number): Promise<AuditEvent[]>;

  saveNotification(notification: OperationalNotification): Promise<void>;
  listNotifications(limit?: number): Promise<OperationalNotification[]>;
}
