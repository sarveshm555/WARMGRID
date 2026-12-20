import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../middleware/validate.js';
import { haversineDistanceKm } from '../services/allocationEngine.js';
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
import type {
  AcknowledgeDeliveryResult,
  IRepository,
  ReserveInventoryInput,
  ReserveInventoryResult,
  SeedSnapshot,
} from './repository.js';

interface LocalStoreState {
  users: Record<string, UserRecord>;
  shelters: Record<string, Shelter>;
  requirements: Record<string, ShelterRequirement>;
  centres: Record<string, CollectionCentre>;
  inventory: Record<string, InventoryBatch>;
  reservations: Record<string, Reservation>;
  deliveries: Record<string, DeliveryAssignment>;
  auditEvents: AuditEvent[];
  notifications: OperationalNotification[];
}

function emptyState(): LocalStoreState {
  return {
    users: {},
    shelters: {},
    requirements: {},
    centres: {},
    inventory: {},
    reservations: {},
    deliveries: {},
    auditEvents: [],
    notifications: [],
  };
}

/**
 * Local transactional repository implementing DynamoDB-compatible conditional writes,
 * optimistic locking (`version`), and atomic multi-record mutations via a serialized mutex.
 */
export class LocalRepository implements IRepository {
  private state: LocalStoreState = emptyState();
  private mutex: Promise<void> = Promise.resolve();
  private readonly persistToDisk: boolean;
  private readonly stateFilePath: string;

  constructor(options?: { dataDir?: string; persistToDisk?: boolean }) {
    this.persistToDisk = options?.persistToDisk ?? true;
    const dir = options?.dataDir ?? path.resolve(process.cwd(), './server/data');
    this.stateFilePath = path.join(dir, 'warmgrid-state.json');
  }

  private async withTransactionLock<T>(fn: () => Promise<T> | T): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.mutex;
    this.mutex = prev.then(() => next);
    await prev;

    const snapshot = structuredClone(this.state);
    try {
      const result = await fn();
      await this.flush();
      return result;
    } catch (err) {
      // Roll back entire state on any failed conditional check or error
      this.state = snapshot;
      throw err;
    } finally {
      release();
    }
  }

  private async flush(): Promise<void> {
    if (!this.persistToDisk) return;
    await fs.mkdir(path.dirname(this.stateFilePath), { recursive: true });
    const tmpPath = `${this.stateFilePath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
    await fs.rename(tmpPath, this.stateFilePath);
  }

  async init(): Promise<void> {
    if (!this.persistToDisk) return;
    try {
      const raw = await fs.readFile(this.stateFilePath, 'utf8');
      this.state = JSON.parse(raw) as LocalStoreState;
    } catch {
      this.state = emptyState();
      await this.flush();
    }
  }

  async hasData(): Promise<boolean> {
    return (
      Object.keys(this.state.users).length > 0 ||
      Object.keys(this.state.shelters).length > 0
    );
  }

  async resetAndSeed(snapshot: SeedSnapshot): Promise<void> {
    await this.withTransactionLock(() => {
      this.state = emptyState();
      for (const u of snapshot.users) this.state.users[u.id] = structuredClone(u);
      for (const s of snapshot.shelters)
        this.state.shelters[s.id] = structuredClone(s);
      for (const r of snapshot.requirements)
        this.state.requirements[r.id] = structuredClone(r);
      for (const c of snapshot.centres)
        this.state.centres[c.id] = structuredClone(c);
      for (const i of snapshot.inventory)
        this.state.inventory[i.id] = structuredClone(i);
      for (const res of snapshot.reservations)
        this.state.reservations[res.id] = structuredClone(res);
      for (const d of snapshot.deliveries)
        this.state.deliveries[d.id] = structuredClone(d);
      this.state.auditEvents = structuredClone(snapshot.auditEvents);
      this.state.notifications = structuredClone(snapshot.notifications);
    });
  }

  async createUser(user: UserRecord): Promise<UserRecord> {
    return this.withTransactionLock(() => {
      const emailLower = user.email.toLowerCase();
      const existing = Object.values(this.state.users).find(
        (u) => u.email.toLowerCase() === emailLower
      );
      if (existing) {
        throw new AppError(
          409,
          'EMAIL_ALREADY_EXISTS',
          'An account with this email already exists'
        );
      }
      this.state.users[user.id] = structuredClone({ ...user, email: emailLower });
      return structuredClone(this.state.users[user.id]);
    });
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    return this.state.users[id] ? structuredClone(this.state.users[id]) : null;
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const emailLower = email.toLowerCase();
    const found = Object.values(this.state.users).find(
      (u) => u.email.toLowerCase() === emailLower
    );
    return found ? structuredClone(found) : null;
  }

  async listUsers(): Promise<UserRecord[]> {
    return Object.values(this.state.users).map((u) => structuredClone(u));
  }

  async updateUser(
    id: string,
    patch: Partial<
      Pick<
        UserRecord,
        'name' | 'city' | 'phone' | 'vehicleType' | 'active' | 'organizationId'
      >
    >
  ): Promise<UserRecord> {
    return this.withTransactionLock(() => {
      const existing = this.state.users[id];
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      const updated: UserRecord = {
        ...existing,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      this.state.users[id] = updated;
      return structuredClone(updated);
    });
  }

  async createShelter(shelter: Shelter): Promise<Shelter> {
    return this.withTransactionLock(() => {
      if (this.state.shelters[shelter.id]) {
        throw new AppError(409, 'SHELTER_EXISTS', 'Shelter ID already exists');
      }
      this.state.shelters[shelter.id] = structuredClone(shelter);
      return structuredClone(shelter);
    });
  }

  async getShelterById(id: string): Promise<Shelter | null> {
    return this.state.shelters[id]
      ? structuredClone(this.state.shelters[id])
      : null;
  }

  async listShelters(): Promise<Shelter[]> {
    return Object.values(this.state.shelters)
      .map((s) => structuredClone(s))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createRequirement(
    req: ShelterRequirement
  ): Promise<ShelterRequirement> {
    return this.withTransactionLock(() => {
      if (!this.state.shelters[req.shelterId]) {
        throw new AppError(404, 'SHELTER_NOT_FOUND', 'Shelter does not exist');
      }
      this.state.requirements[req.id] = structuredClone(req);
      return structuredClone(req);
    });
  }

  async getRequirementById(id: string): Promise<ShelterRequirement | null> {
    return this.state.requirements[id]
      ? structuredClone(this.state.requirements[id])
      : null;
  }

  async listRequirements(): Promise<ShelterRequirement[]> {
    return Object.values(this.state.requirements)
      .map((r) => structuredClone(r))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updateRequirement(
    id: string,
    patch: {
      quantityRequested?: number;
      urgency?: UrgencyLevel;
      notes?: string;
      status?: RequirementStatus;
    }
  ): Promise<ShelterRequirement> {
    return this.withTransactionLock(() => {
      const existing = this.state.requirements[id];
      if (!existing) {
        throw new AppError(
          404,
          'REQUIREMENT_NOT_FOUND',
          'Requirement not found'
        );
      }
      const nextRequested =
        patch.quantityRequested ?? existing.quantityRequested;
      if (
        nextRequested <
        existing.quantityFulfilled + existing.quantityReserved
      ) {
        throw new AppError(
          409,
          'INVALID_QUANTITY_UPDATE',
          `Cannot reduce requested quantity below already reserved/fulfilled units (${existing.quantityFulfilled + existing.quantityReserved})`
        );
      }

      let nextStatus = patch.status ?? existing.status;
      if (nextRequested > existing.quantityFulfilled + existing.quantityReserved) {
        if (existing.quantityReserved > 0 || existing.quantityFulfilled > 0) {
          nextStatus = 'PARTIALLY_ALLOCATED';
        } else if (nextStatus !== 'CANCELLED') {
          nextStatus = 'OPEN';
        }
      }

      const updated: ShelterRequirement = {
        ...existing,
        quantityRequested: nextRequested,
        urgency: patch.urgency ?? existing.urgency,
        notes: patch.notes ?? existing.notes,
        status: nextStatus,
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      this.state.requirements[id] = updated;
      return structuredClone(updated);
    });
  }

  async createCentre(centre: CollectionCentre): Promise<CollectionCentre> {
    return this.withTransactionLock(() => {
      if (this.state.centres[centre.id]) {
        throw new AppError(
          409,
          'CENTRE_EXISTS',
          'Collection centre already exists'
        );
      }
      this.state.centres[centre.id] = structuredClone(centre);
      return structuredClone(centre);
    });
  }

  async getCentreById(id: string): Promise<CollectionCentre | null> {
    return this.state.centres[id]
      ? structuredClone(this.state.centres[id])
      : null;
  }

  async listCentres(): Promise<CollectionCentre[]> {
    return Object.values(this.state.centres)
      .map((c) => structuredClone(c))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createInventoryBatch(batch: InventoryBatch): Promise<InventoryBatch> {
    return this.withTransactionLock(() => {
      if (!this.state.centres[batch.centreId]) {
        throw new AppError(
          404,
          'CENTRE_NOT_FOUND',
          'Collection centre does not exist'
        );
      }
      this.state.inventory[batch.id] = structuredClone(batch);
      return structuredClone(batch);
    });
  }

  async getInventoryById(id: string): Promise<InventoryBatch | null> {
    return this.state.inventory[id]
      ? structuredClone(this.state.inventory[id])
      : null;
  }

  async listInventory(): Promise<InventoryBatch[]> {
    return Object.values(this.state.inventory)
      .map((i) => structuredClone(i))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async updateInventoryStock(
    id: string,
    input: {
      deltaAvailable?: number;
      condition?: ItemCondition;
      itemName?: string;
      expectedVersion?: number;
    }
  ): Promise<InventoryBatch> {
    return this.withTransactionLock(() => {
      const existing = this.state.inventory[id];
      if (!existing) {
        throw new AppError(
          404,
          'INVENTORY_NOT_FOUND',
          'Inventory batch not found'
        );
      }
      if (
        input.expectedVersion !== undefined &&
        existing.version !== input.expectedVersion
      ) {
        throw new AppError(
          409,
          'CONFLICT_OPTIMISTIC_LOCK',
          `Inventory version conflict: expected v${input.expectedVersion}, current v${existing.version}`
        );
      }
      const delta = input.deltaAvailable ?? 0;
      const nextAvailable = existing.availableQuantity + delta;
      if (nextAvailable < 0) {
        throw new AppError(
          409,
          'INSUFFICIENT_AVAILABLE_STOCK',
          `Cannot reduce available quantity below 0 (current available: ${existing.availableQuantity})`
        );
      }
      const nextTotal =
        nextAvailable +
        existing.reservedQuantity +
        existing.distributedQuantity;

      const updated: InventoryBatch = {
        ...existing,
        itemName: input.itemName ?? existing.itemName,
        condition: input.condition ?? existing.condition,
        availableQuantity: nextAvailable,
        totalQuantity: nextTotal,
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      this.state.inventory[id] = updated;
      return structuredClone(updated);
    });
  }

  async reserveInventoryAtomically(
    input: ReserveInventoryInput
  ): Promise<ReserveInventoryResult> {
    return this.withTransactionLock(() => {
      const batch = this.state.inventory[input.inventoryId];
      if (!batch) {
        throw new AppError(
          404,
          'INVENTORY_NOT_FOUND',
          'Inventory batch not found'
        );
      }
      const req = this.state.requirements[input.requirementId];
      if (!req) {
        throw new AppError(
          404,
          'REQUIREMENT_NOT_FOUND',
          'Shelter requirement not found'
        );
      }
      if (batch.category !== req.category) {
        throw new AppError(
          400,
          'CATEGORY_MISMATCH',
          `Inventory category (${batch.category}) does not match requirement category (${req.category})`
        );
      }
      if (req.status === 'CANCELLED' || req.status === 'FULFILLED') {
        throw new AppError(
          409,
          'REQUIREMENT_CLOSED',
          `Requirement is already ${req.status}`
        );
      }

      // ConditionExpression #1: Optimistic lock + availableQuantity >= qty
      if (
        input.expectedInventoryVersion !== undefined &&
        batch.version !== input.expectedInventoryVersion
      ) {
        throw new AppError(
          409,
          'CONFLICT_OPTIMISTIC_LOCK',
          `Concurrent modification detected on inventory batch ${batch.id}. Available right now: ${batch.availableQuantity}.`
        );
      }
      if (batch.availableQuantity < input.quantity) {
        throw new AppError(
          409,
          'CONFLICT_INSUFFICIENT_STOCK',
          `Insufficient available stock in ${batch.itemName}: requested ${input.quantity}, only ${batch.availableQuantity} available.`
        );
      }

      // ConditionExpression #2: Requirement remaining demand >= qty + version lock
      if (
        input.expectedRequirementVersion !== undefined &&
        req.version !== input.expectedRequirementVersion
      ) {
        throw new AppError(
          409,
          'CONFLICT_REQUIREMENT_VERSION',
          'Concurrent modification detected on shelter requirement'
        );
      }
      const remainingDemand =
        req.quantityRequested - req.quantityFulfilled - req.quantityReserved;
      if (remainingDemand < input.quantity) {
        throw new AppError(
          409,
          'CONFLICT_EXCEEDS_DEMAND',
          `Reservation of ${input.quantity} exceeds shelter remaining demand of ${remainingDemand}.`
        );
      }

      const centre = this.state.centres[batch.centreId];
      const shelter = this.state.shelters[req.shelterId];
      if (!centre || !shelter) {
        throw new AppError(
          404,
          'ENTITY_MISSING',
          'Linked collection centre or shelter not found'
        );
      }

      if (input.assignVolunteerId) {
        const vol = this.state.users[input.assignVolunteerId];
        if (!vol || vol.role !== 'VOLUNTEER') {
          throw new AppError(
            400,
            'INVALID_VOLUNTEER',
            'Assigned user is not an active volunteer'
          );
        }
      }

      const now = new Date().toISOString();

      const updatedBatch: InventoryBatch = {
        ...batch,
        availableQuantity: batch.availableQuantity - input.quantity,
        reservedQuantity: batch.reservedQuantity + input.quantity,
        version: batch.version + 1,
        updatedAt: now,
      };

      const nextReserved = req.quantityReserved + input.quantity;
      const nextRemaining =
        req.quantityRequested - req.quantityFulfilled - nextReserved;
      const nextReqStatus: RequirementStatus =
        nextRemaining === 0 ? 'ALLOCATED' : 'PARTIALLY_ALLOCATED';

      const updatedReq: ShelterRequirement = {
        ...req,
        quantityReserved: nextReserved,
        status: nextReqStatus,
        version: req.version + 1,
        updatedAt: now,
      };

      const reservation: Reservation = {
        id: `res-${crypto.randomUUID().slice(0, 8)}`,
        inventoryId: batch.id,
        centreId: centre.id,
        centreName: centre.name,
        shelterId: shelter.id,
        shelterName: shelter.name,
        requirementId: req.id,
        category: req.category,
        quantity: input.quantity,
        status: 'RESERVED',
        allocationScore: input.allocationScore,
        allocationExplanation: input.allocationExplanation,
        createdByUserId: input.actorUserId,
        isSimulated: batch.isSimulated || req.isSimulated,
        createdAt: now,
        updatedAt: now,
      };

      const distanceKm = haversineDistanceKm(
        centre.latitude,
        centre.longitude,
        shelter.latitude,
        shelter.longitude
      );

      const delivery: DeliveryAssignment = {
        id: `del-${crypto.randomUUID().slice(0, 8)}`,
        reservationId: reservation.id,
        inventoryId: batch.id,
        centreId: centre.id,
        centreName: centre.name,
        pickupLocation: {
          city: centre.city,
          address: centre.address,
          latitude: centre.latitude,
          longitude: centre.longitude,
        },
        shelterId: shelter.id,
        shelterName: shelter.name,
        dropoffLocation: {
          city: shelter.city,
          address: shelter.address,
          latitude: shelter.latitude,
          longitude: shelter.longitude,
        },
        requirementId: req.id,
        category: req.category,
        quantity: input.quantity,
        urgency: req.urgency,
        distanceKm,
        volunteerId: input.assignVolunteerId ?? null,
        volunteerName: input.assignVolunteerName ?? null,
        status: input.assignVolunteerId ? 'ASSIGNED' : 'AVAILABLE',
        pickupConfirmedAt: null,
        inTransitAt: null,
        deliveredAt: null,
        acknowledgedAt: null,
        acknowledgedByUserId: null,
        evidence: null,
        version: 1,
        isSimulated: reservation.isSimulated,
        createdAt: now,
        updatedAt: now,
      };

      this.state.inventory[batch.id] = updatedBatch;
      this.state.requirements[req.id] = updatedReq;
      this.state.reservations[reservation.id] = reservation;
      this.state.deliveries[delivery.id] = delivery;
      this.state.auditEvents.unshift({
        id: `aud-${crypto.randomUUID().slice(0, 8)}`,
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        action: 'INVENTORY_RESERVED',
        entityType: 'RESERVATION',
        entityId: reservation.id,
        summary: `Atomically reserved ${input.quantity} ${batch.category} from ${centre.name} for ${shelter.name}`,
        metadata: {
          inventoryId: batch.id,
          requirementId: req.id,
          deliveryId: delivery.id,
          allocationScore: input.allocationScore,
        },
        createdAt: now,
      });

      return {
        reservation: structuredClone(reservation),
        delivery: structuredClone(delivery),
        inventory: structuredClone(updatedBatch),
        requirement: structuredClone(updatedReq),
      };
    });
  }

  async claimDeliveryAtomically(input: {
    deliveryId: string;
    volunteerId: string;
    volunteerName: string;
    expectedVersion?: number;
  }): Promise<DeliveryAssignment> {
    return this.withTransactionLock(() => {
      const delivery = this.state.deliveries[input.deliveryId];
      if (!delivery) {
        throw new AppError(
          404,
          'DELIVERY_NOT_FOUND',
          'Delivery assignment not found'
        );
      }
      if (
        input.expectedVersion !== undefined &&
        delivery.version !== input.expectedVersion
      ) {
        throw new AppError(
          409,
          'CONFLICT_OPTIMISTIC_LOCK',
          'Assignment state changed concurrently; please refresh'
        );
      }
      if (delivery.volunteerId !== null || delivery.status !== 'AVAILABLE') {
        throw new AppError(
          409,
          'CONFLICT_ALREADY_CLAIMED',
          `Assignment already claimed by ${delivery.volunteerName ?? 'another volunteer'} (${delivery.status})`
        );
      }

      const now = new Date().toISOString();
      const updated: DeliveryAssignment = {
        ...delivery,
        volunteerId: input.volunteerId,
        volunteerName: input.volunteerName,
        status: 'ASSIGNED',
        version: delivery.version + 1,
        updatedAt: now,
      };
      this.state.deliveries[delivery.id] = updated;
      this.state.auditEvents.unshift({
        id: `aud-${crypto.randomUUID().slice(0, 8)}`,
        actorUserId: input.volunteerId,
        actorRole: 'VOLUNTEER',
        action: 'ASSIGNMENT_CLAIMED',
        entityType: 'DELIVERY',
        entityId: delivery.id,
        summary: `Volunteer ${input.volunteerName} claimed delivery of ${delivery.quantity} ${delivery.category} to ${delivery.shelterName}`,
        createdAt: now,
      });

      return structuredClone(updated);
    });
  }

  async attachDeliveryEvidence(input: {
    deliveryId: string;
    evidence: DeliveryEvidence;
    actorUserId: string;
    actorRole: UserRole;
  }): Promise<DeliveryAssignment> {
    return this.withTransactionLock(() => {
      const delivery = this.state.deliveries[input.deliveryId];
      if (!delivery) {
        throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
      }
      if (
        input.actorRole !== 'ADMIN' &&
        delivery.volunteerId !== input.actorUserId
      ) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only the assigned volunteer or an admin can attach delivery evidence'
        );
      }
      if (
        delivery.status !== 'PICKED_UP' &&
        delivery.status !== 'IN_TRANSIT' &&
        delivery.status !== 'DELIVERED'
      ) {
        throw new AppError(
          409,
          'INVALID_DELIVERY_STATE',
          `Confirm pickup before uploading delivery evidence (current status: ${delivery.status})`
        );
      }

      const now = new Date().toISOString();
      const updated: DeliveryAssignment = {
        ...delivery,
        evidence: structuredClone(input.evidence),
        version: delivery.version + 1,
        updatedAt: now,
      };
      this.state.deliveries[delivery.id] = updated;
      this.state.auditEvents.unshift({
        id: `aud-${crypto.randomUUID().slice(0, 8)}`,
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        action: 'DELIVERY_EVIDENCE_UPLOADED',
        entityType: 'DELIVERY',
        entityId: delivery.id,
        summary: `Uploaded verification evidence (${input.evidence.fileName}) for delivery ${delivery.id}`,
        createdAt: now,
      });
      return structuredClone(updated);
    });
  }

  async updateDeliveryProgress(input: {
    deliveryId: string;
    nextStatus: 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED';
    actorUserId: string;
    actorRole: UserRole;
    evidence?: DeliveryEvidence;
  }): Promise<DeliveryAssignment> {
    return this.withTransactionLock(() => {
      const delivery = this.state.deliveries[input.deliveryId];
      if (!delivery) {
        throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
      }
      if (
        input.actorRole !== 'ADMIN' &&
        delivery.volunteerId !== input.actorUserId
      ) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only the assigned volunteer or an admin can update delivery progress'
        );
      }

      const now = new Date().toISOString();
      const nextEvidence = input.evidence ?? delivery.evidence;

      if (input.nextStatus === 'PICKED_UP') {
        if (delivery.status !== 'ASSIGNED') {
          throw new AppError(
            409,
            'INVALID_DELIVERY_STATE',
            `Cannot confirm pickup from state ${delivery.status}`
          );
        }
      } else if (input.nextStatus === 'IN_TRANSIT') {
        if (delivery.status !== 'PICKED_UP') {
          throw new AppError(
            409,
            'INVALID_DELIVERY_STATE',
            `Cannot mark in-transit from state ${delivery.status}`
          );
        }
      } else if (input.nextStatus === 'DELIVERED') {
        if (
          delivery.status !== 'PICKED_UP' &&
          delivery.status !== 'IN_TRANSIT'
        ) {
          throw new AppError(
            409,
            'INVALID_DELIVERY_STATE',
            `Must confirm pickup before marking delivered (current state: ${delivery.status})`
          );
        }
        if (!nextEvidence) {
          throw new AppError(
            400,
            'EVIDENCE_REQUIRED',
            'Delivery verification evidence must be uploaded before marking delivery completed'
          );
        }
      }

      const updated: DeliveryAssignment = {
        ...delivery,
        status: input.nextStatus,
        pickupConfirmedAt:
          input.nextStatus === 'PICKED_UP'
            ? now
            : delivery.pickupConfirmedAt,
        inTransitAt:
          input.nextStatus === 'IN_TRANSIT' ? now : delivery.inTransitAt,
        deliveredAt:
          input.nextStatus === 'DELIVERED' ? now : delivery.deliveredAt,
        evidence: nextEvidence,
        version: delivery.version + 1,
        updatedAt: now,
      };
      this.state.deliveries[delivery.id] = updated;

      const req = this.state.requirements[delivery.requirementId];
      if (
        req &&
        (input.nextStatus === 'PICKED_UP' || input.nextStatus === 'IN_TRANSIT')
      ) {
        this.state.requirements[req.id] = {
          ...req,
          status: 'IN_TRANSIT',
          version: req.version + 1,
          updatedAt: now,
        };
      }

      this.state.auditEvents.unshift({
        id: `aud-${crypto.randomUUID().slice(0, 8)}`,
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        action: `DELIVERY_${input.nextStatus}`,
        entityType: 'DELIVERY',
        entityId: delivery.id,
        summary: `Delivery ${delivery.id} updated to ${input.nextStatus}`,
        createdAt: now,
      });

      return structuredClone(updated);
    });
  }

  async acknowledgeDeliveryAtomically(input: {
    deliveryId: string;
    actorUserId: string;
    actorRole: UserRole;
    notes?: string;
  }): Promise<AcknowledgeDeliveryResult> {
    return this.withTransactionLock(() => {
      const delivery = this.state.deliveries[input.deliveryId];
      if (!delivery) {
        throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
      }
      if (delivery.status !== 'DELIVERED') {
        throw new AppError(
          409,
          'INVALID_DELIVERY_STATE',
          `Delivery must be DELIVERED before shelter acknowledgement (current state: ${delivery.status})`
        );
      }

      const reservation = this.state.reservations[delivery.reservationId];
      const inventory = this.state.inventory[delivery.inventoryId];
      const requirement = this.state.requirements[delivery.requirementId];
      if (!reservation || !inventory || !requirement) {
        throw new AppError(
          404,
          'LINKED_RECORD_MISSING',
          'Linked reservation, inventory, or requirement record missing'
        );
      }
      if (inventory.reservedQuantity < delivery.quantity) {
        throw new AppError(
          409,
          'INVENTORY_STATE_CONFLICT',
          'Reserved inventory quantity is smaller than delivery quantity'
        );
      }

      const now = new Date().toISOString();

      const updatedDelivery: DeliveryAssignment = {
        ...delivery,
        status: 'ACKNOWLEDGED',
        acknowledgedAt: now,
        acknowledgedByUserId: input.actorUserId,
        acknowledgementNotes: input.notes,
        version: delivery.version + 1,
        updatedAt: now,
      };

      const updatedReservation: Reservation = {
        ...reservation,
        status: 'CONSUMED',
        updatedAt: now,
      };

      const updatedInventory: InventoryBatch = {
        ...inventory,
        reservedQuantity: inventory.reservedQuantity - delivery.quantity,
        distributedQuantity: inventory.distributedQuantity + delivery.quantity,
        version: inventory.version + 1,
        updatedAt: now,
      };

      const nextReqReserved = Math.max(
        0,
        requirement.quantityReserved - delivery.quantity
      );
      const nextReqFulfilled =
        requirement.quantityFulfilled + delivery.quantity;
      const nextReqStatus: RequirementStatus =
        nextReqFulfilled >= requirement.quantityRequested
          ? 'FULFILLED'
          : nextReqReserved > 0
            ? 'PARTIALLY_ALLOCATED'
            : 'OPEN';

      const updatedRequirement: ShelterRequirement = {
        ...requirement,
        quantityReserved: nextReqReserved,
        quantityFulfilled: nextReqFulfilled,
        status: nextReqStatus,
        version: requirement.version + 1,
        updatedAt: now,
      };

      this.state.deliveries[delivery.id] = updatedDelivery;
      this.state.reservations[reservation.id] = updatedReservation;
      this.state.inventory[inventory.id] = updatedInventory;
      this.state.requirements[requirement.id] = updatedRequirement;
      this.state.auditEvents.unshift({
        id: `aud-${crypto.randomUUID().slice(0, 8)}`,
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        action: 'DELIVERY_ACKNOWLEDGED',
        entityType: 'DELIVERY',
        entityId: delivery.id,
        summary: `Shelter confirmed receipt of ${delivery.quantity} ${delivery.category} (${delivery.shelterName})`,
        metadata: {
          reservationId: reservation.id,
          inventoryId: inventory.id,
          requirementId: requirement.id,
        },
        createdAt: now,
      });

      return {
        delivery: structuredClone(updatedDelivery),
        reservation: structuredClone(updatedReservation),
        inventory: structuredClone(updatedInventory),
        requirement: structuredClone(updatedRequirement),
      };
    });
  }

  async listReservations(): Promise<Reservation[]> {
    return Object.values(this.state.reservations)
      .map((r) => structuredClone(r))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getDeliveryById(id: string): Promise<DeliveryAssignment | null> {
    return this.state.deliveries[id]
      ? structuredClone(this.state.deliveries[id])
      : null;
  }

  async listDeliveries(): Promise<DeliveryAssignment[]> {
    return Object.values(this.state.deliveries)
      .map((d) => structuredClone(d))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async addAuditEvent(event: AuditEvent): Promise<void> {
    await this.withTransactionLock(() => {
      this.state.auditEvents.unshift(structuredClone(event));
      if (this.state.auditEvents.length > 500) {
        this.state.auditEvents.length = 500;
      }
    });
  }

  async listAuditEvents(limit = 100): Promise<AuditEvent[]> {
    return this.state.auditEvents
      .slice(0, limit)
      .map((e) => structuredClone(e));
  }

  async saveNotification(notification: OperationalNotification): Promise<void> {
    await this.withTransactionLock(() => {
      this.state.notifications.unshift(structuredClone(notification));
      if (this.state.notifications.length > 100) {
        this.state.notifications.length = 100;
      }
    });
  }

  async listNotifications(limit = 50): Promise<OperationalNotification[]> {
    return this.state.notifications
      .slice(0, limit)
      .map((n) => structuredClone(n));
  }
}
