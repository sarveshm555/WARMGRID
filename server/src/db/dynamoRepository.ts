import crypto from 'node:crypto';
import {
  DynamoDBClient,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { config } from '../config/env.js';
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

/**
 * Amazon DynamoDB Single-Table Repository (AWS SDK v3).
 * Uses TransactWriteCommand and ConditionExpressions for atomic reservations
 * and duplicate volunteer assignment prevention.
 */
export class DynamoRepository implements IRepository {
  private readonly docClient: DynamoDBDocumentClient;
  private readonly tableName: string;

  constructor(tableName = config.dynamoTableName, region = config.awsRegion) {
    const rawClient = new DynamoDBClient({ region });
    this.docClient = DynamoDBDocumentClient.from(rawClient, {
      marshallOptions: { removeUndefinedValues: true },
    });
    this.tableName = tableName;
  }

  async init(): Promise<void> {
    // Table is provisioned via AWS SAM (infrastructure/template.yaml)
  }

  private stripKeys<T>(item: Record<string, unknown> | undefined): T | null {
    if (!item) return null;
    const {
      PK: _pk,
      SK: _sk,
      GSI1PK: _g1p,
      GSI1SK: _g1s,
      GSI2PK: _g2p,
      GSI2SK: _g2s,
      recordType: _rt,
      entityType: rawEntityType,
      ...rest
    } = item;
    // Preserve AuditEvent.entityType ('USER' | 'DELIVERY' | ...) while stripping table-level entity tags
    if (
      rawEntityType &&
      typeof item.action === 'string' &&
      typeof item.summary === 'string'
    ) {
      return { ...rest, entityType: rawEntityType } as T;
    }
    return rest as T;
  }

  private async queryByGsi1<T>(gsi1pk: string, limit?: number): Promise<T[]> {
    const collected: T[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const res = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :pk',
          ExpressionAttributeValues: { ':pk': gsi1pk },
          ScanIndexForward: false,
          Limit: limit,
          ExclusiveStartKey: exclusiveStartKey,
        })
      );
      for (const item of res.Items ?? []) {
        const stripped = this.stripKeys<T>(item);
        if (stripped !== null) collected.push(stripped);
      }
      exclusiveStartKey = res.LastEvaluatedKey;
      if (limit !== undefined && collected.length >= limit) break;
    } while (exclusiveStartKey);

    return limit !== undefined ? collected.slice(0, limit) : collected;
  }

  async hasData(): Promise<boolean> {
    const res = await this.docClient.send(
      new ScanCommand({
        TableName: this.tableName,
        Limit: 1,
      })
    );
    return (res.Items?.length ?? 0) > 0;
  }

  async resetAndSeed(snapshot: SeedSnapshot): Promise<void> {
    for (const u of snapshot.users) {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            ...u,
            email: u.email.toLowerCase(),
            entityType: 'USER',
            PK: `USER#${u.id}`,
            SK: 'PROFILE',
            GSI1PK: 'USERS',
            GSI1SK: `ROLE#${u.role}#${u.id}`,
            GSI2PK: `EMAIL#${u.email.toLowerCase()}`,
            GSI2SK: 'USER',
          },
        })
      );
    }
    for (const s of snapshot.shelters) {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            ...s,
            entityType: 'SHELTER',
            PK: `SHELTER#${s.id}`,
            SK: 'METADATA',
            GSI1PK: 'SHELTERS',
            GSI1SK: `${s.city}#${s.id}`,
          },
        })
      );
    }
    for (const r of snapshot.requirements) {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            ...r,
            entityType: 'REQUIREMENT',
            PK: `SHELTER#${r.shelterId}`,
            SK: `REQ#${r.id}`,
            GSI1PK: 'REQUIREMENTS',
            GSI1SK: `${r.createdAt}#${r.id}`,
            GSI2PK: `REQ#${r.id}`,
            GSI2SK: 'METADATA',
          },
        })
      );
    }
    for (const c of snapshot.centres) {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            ...c,
            entityType: 'CENTRE',
            PK: `CENTRE#${c.id}`,
            SK: 'METADATA',
            GSI1PK: 'CENTRES',
            GSI1SK: `${c.city}#${c.id}`,
          },
        })
      );
    }
    for (const i of snapshot.inventory) {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            ...i,
            entityType: 'INVENTORY',
            PK: `CENTRE#${i.centreId}`,
            SK: `INV#${i.id}`,
            GSI1PK: 'INVENTORY',
            GSI1SK: `${i.category}#${i.id}`,
            GSI2PK: `INV#${i.id}`,
            GSI2SK: 'METADATA',
          },
        })
      );
    }
    for (const res of snapshot.reservations) {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            ...res,
            entityType: 'RESERVATION',
            PK: `RES#${res.id}`,
            SK: 'METADATA',
            GSI1PK: 'RESERVATIONS',
            GSI1SK: `${res.createdAt}#${res.id}`,
            GSI2PK: `CENTRE#${res.centreId}`,
            GSI2SK: `RES#${res.id}`,
          },
        })
      );
    }
    for (const d of snapshot.deliveries) {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            ...d,
            entityType: 'DELIVERY',
            PK: `DELIVERY#${d.id}`,
            SK: 'METADATA',
            GSI1PK: 'DELIVERIES',
            GSI1SK: `${d.createdAt}#${d.id}`,
            GSI2PK: d.volunteerId ? `VOLUNTEER#${d.volunteerId}` : 'UNASSIGNED',
            GSI2SK: `DELIVERY#${d.id}`,
          },
        })
      );
    }
    for (const e of snapshot.auditEvents) {
      await this.addAuditEvent(e);
    }
    for (const n of snapshot.notifications) {
      await this.saveNotification(n);
    }
  }

  async createUser(user: UserRecord): Promise<UserRecord> {
    const emailLower = user.email.toLowerCase();
    const existing = await this.getUserByEmail(emailLower);
    if (existing) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'An account with this email already exists'
      );
    }
    const clean = { ...user, email: emailLower };
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...clean,
          entityType: 'USER',
          PK: `USER#${clean.id}`,
          SK: 'PROFILE',
          GSI1PK: 'USERS',
          GSI1SK: `ROLE#${clean.role}#${clean.id}`,
          GSI2PK: `EMAIL#${emailLower}`,
          GSI2SK: 'USER',
        },
        ConditionExpression: 'attribute_not_exists(PK)',
      })
    );
    return clean;
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `USER#${id}`, SK: 'PROFILE' },
      })
    );
    return this.stripKeys<UserRecord>(res.Item);
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk AND GSI2SK = :sk',
        ExpressionAttributeValues: {
          ':pk': `EMAIL#${email.toLowerCase()}`,
          ':sk': 'USER',
        },
        Limit: 1,
      })
    );
    return this.stripKeys<UserRecord>(res.Items?.[0]);
  }

  async listUsers(): Promise<UserRecord[]> {
    return this.queryByGsi1<UserRecord>('USERS');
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
    const existing = await this.getUserById(id);
    if (!existing) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    const updated: UserRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...updated,
          entityType: 'USER',
          PK: `USER#${updated.id}`,
          SK: 'PROFILE',
          GSI1PK: 'USERS',
          GSI1SK: `ROLE#${updated.role}#${updated.id}`,
          GSI2PK: `EMAIL#${updated.email.toLowerCase()}`,
          GSI2SK: 'USER',
        },
      })
    );
    return updated;
  }

  async createShelter(shelter: Shelter): Promise<Shelter> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...shelter,
          entityType: 'SHELTER',
          PK: `SHELTER#${shelter.id}`,
          SK: 'METADATA',
          GSI1PK: 'SHELTERS',
          GSI1SK: `${shelter.city}#${shelter.id}`,
        },
        ConditionExpression: 'attribute_not_exists(PK)',
      })
    );
    return shelter;
  }

  async getShelterById(id: string): Promise<Shelter | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `SHELTER#${id}`, SK: 'METADATA' },
      })
    );
    return this.stripKeys<Shelter>(res.Item);
  }

  async listShelters(): Promise<Shelter[]> {
    return this.queryByGsi1<Shelter>('SHELTERS');
  }

  async createRequirement(
    req: ShelterRequirement
  ): Promise<ShelterRequirement> {
    const shelter = await this.getShelterById(req.shelterId);
    if (!shelter) {
      throw new AppError(404, 'SHELTER_NOT_FOUND', 'Shelter does not exist');
    }
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...req,
          entityType: 'REQUIREMENT',
          PK: `SHELTER#${req.shelterId}`,
          SK: `REQ#${req.id}`,
          GSI1PK: 'REQUIREMENTS',
          GSI1SK: `${req.createdAt}#${req.id}`,
          GSI2PK: `REQ#${req.id}`,
          GSI2SK: 'METADATA',
        },
        ConditionExpression: 'attribute_not_exists(SK)',
      })
    );
    return req;
  }

  async getRequirementById(id: string): Promise<ShelterRequirement | null> {
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk AND GSI2SK = :sk',
        ExpressionAttributeValues: { ':pk': `REQ#${id}`, ':sk': 'METADATA' },
        Limit: 1,
      })
    );
    return this.stripKeys<ShelterRequirement>(res.Items?.[0]);
  }

  async listRequirements(): Promise<ShelterRequirement[]> {
    return this.queryByGsi1<ShelterRequirement>('REQUIREMENTS');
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
    const existing = await this.getRequirementById(id);
    if (!existing) {
      throw new AppError(404, 'REQUIREMENT_NOT_FOUND', 'Requirement not found');
    }
    const nextRequested = patch.quantityRequested ?? existing.quantityRequested;
    if (nextRequested < existing.quantityFulfilled + existing.quantityReserved) {
      throw new AppError(
        409,
        'INVALID_QUANTITY_UPDATE',
        'Cannot reduce requested quantity below reserved/fulfilled amount'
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

    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `SHELTER#${existing.shelterId}`, SK: `REQ#${existing.id}` },
        UpdateExpression:
          'SET quantityRequested = :qr, urgency = :u, notes = :n, #st = :st, version = :nv, updatedAt = :now',
        ConditionExpression: 'version = :ev',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: {
          ':qr': updated.quantityRequested,
          ':u': updated.urgency,
          ':n': updated.notes ?? '',
          ':st': updated.status,
          ':nv': updated.version,
          ':ev': existing.version,
          ':now': updated.updatedAt,
        },
      })
    );
    return updated;
  }

  async createCentre(centre: CollectionCentre): Promise<CollectionCentre> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...centre,
          entityType: 'CENTRE',
          PK: `CENTRE#${centre.id}`,
          SK: 'METADATA',
          GSI1PK: 'CENTRES',
          GSI1SK: `${centre.city}#${centre.id}`,
        },
        ConditionExpression: 'attribute_not_exists(PK)',
      })
    );
    return centre;
  }

  async getCentreById(id: string): Promise<CollectionCentre | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `CENTRE#${id}`, SK: 'METADATA' },
      })
    );
    return this.stripKeys<CollectionCentre>(res.Item);
  }

  async listCentres(): Promise<CollectionCentre[]> {
    return this.queryByGsi1<CollectionCentre>('CENTRES');
  }

  async createInventoryBatch(batch: InventoryBatch): Promise<InventoryBatch> {
    const centre = await this.getCentreById(batch.centreId);
    if (!centre) {
      throw new AppError(
        404,
        'CENTRE_NOT_FOUND',
        'Collection centre does not exist'
      );
    }
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...batch,
          entityType: 'INVENTORY',
          PK: `CENTRE#${batch.centreId}`,
          SK: `INV#${batch.id}`,
          GSI1PK: 'INVENTORY',
          GSI1SK: `${batch.category}#${batch.id}`,
          GSI2PK: `INV#${batch.id}`,
          GSI2SK: 'METADATA',
        },
        ConditionExpression: 'attribute_not_exists(SK)',
      })
    );
    return batch;
  }

  async getInventoryById(id: string): Promise<InventoryBatch | null> {
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk AND GSI2SK = :sk',
        ExpressionAttributeValues: { ':pk': `INV#${id}`, ':sk': 'METADATA' },
        Limit: 1,
      })
    );
    return this.stripKeys<InventoryBatch>(res.Items?.[0]);
  }

  async listInventory(): Promise<InventoryBatch[]> {
    return this.queryByGsi1<InventoryBatch>('INVENTORY');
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
    const existing = await this.getInventoryById(id);
    if (!existing) {
      throw new AppError(404, 'INVENTORY_NOT_FOUND', 'Inventory batch not found');
    }
    const delta = input.deltaAvailable ?? 0;
    const expectedV = input.expectedVersion ?? existing.version;
    const nextAvailable = existing.availableQuantity + delta;
    if (nextAvailable < 0) {
      throw new AppError(
        409,
        'INSUFFICIENT_AVAILABLE_STOCK',
        'Available stock cannot go negative'
      );
    }
    const updated: InventoryBatch = {
      ...existing,
      itemName: input.itemName ?? existing.itemName,
      condition: input.condition ?? existing.condition,
      availableQuantity: nextAvailable,
      totalQuantity:
        nextAvailable + existing.reservedQuantity + existing.distributedQuantity,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    };

    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: `CENTRE#${existing.centreId}`, SK: `INV#${existing.id}` },
          UpdateExpression:
            'SET itemName = :name, #cond = :cond, availableQuantity = :avail, totalQuantity = :tot, version = :nv, updatedAt = :now',
          ConditionExpression: 'version = :ev AND availableQuantity >= :minAvail',
          ExpressionAttributeNames: { '#cond': 'condition' },
          ExpressionAttributeValues: {
            ':name': updated.itemName,
            ':cond': updated.condition,
            ':avail': updated.availableQuantity,
            ':tot': updated.totalQuantity,
            ':nv': updated.version,
            ':ev': expectedV,
            ':minAvail': delta < 0 ? Math.abs(delta) : 0,
            ':now': updated.updatedAt,
          },
        })
      );
      return updated;
    } catch (err) {
      if (
        err instanceof Error &&
        err.name === 'ConditionalCheckFailedException'
      ) {
        throw new AppError(
          409,
          'CONFLICT_OPTIMISTIC_LOCK',
          'Concurrent inventory update detected'
        );
      }
      throw err;
    }
  }

  async reserveInventoryAtomically(
    input: ReserveInventoryInput
  ): Promise<ReserveInventoryResult> {
    const batch = await this.getInventoryById(input.inventoryId);
    if (!batch) {
      throw new AppError(404, 'INVENTORY_NOT_FOUND', 'Inventory batch not found');
    }
    const req = await this.getRequirementById(input.requirementId);
    if (!req) {
      throw new AppError(
        404,
        'REQUIREMENT_NOT_FOUND',
        'Shelter requirement not found'
      );
    }
    if (batch.category !== req.category) {
      throw new AppError(400, 'CATEGORY_MISMATCH', 'Item category mismatch');
    }
    if (req.status === 'CANCELLED' || req.status === 'FULFILLED') {
      throw new AppError(
        409,
        'REQUIREMENT_CLOSED',
        `Requirement is already ${req.status}`
      );
    }

    const expectedInvVersion = input.expectedInventoryVersion ?? batch.version;
    const expectedReqVersion = input.expectedRequirementVersion ?? req.version;

    if (batch.availableQuantity < input.quantity) {
      throw new AppError(
        409,
        'CONFLICT_INSUFFICIENT_STOCK',
        `Insufficient available stock: requested ${input.quantity}, available ${batch.availableQuantity}`
      );
    }
    const remainingDemand =
      req.quantityRequested - req.quantityFulfilled - req.quantityReserved;
    if (remainingDemand < input.quantity) {
      throw new AppError(
        409,
        'CONFLICT_EXCEEDS_DEMAND',
        `Requested reservation exceeds remaining demand (${remainingDemand})`
      );
    }

    const centre = await this.getCentreById(batch.centreId);
    const shelter = await this.getShelterById(req.shelterId);
    if (!centre || !shelter) {
      throw new AppError(404, 'ENTITY_MISSING', 'Centre or shelter missing');
    }

    const now = new Date().toISOString();
    const nextReserved = req.quantityReserved + input.quantity;
    const nextRemaining =
      req.quantityRequested - req.quantityFulfilled - nextReserved;
    const nextReqStatus: RequirementStatus =
      nextRemaining === 0 ? 'ALLOCATED' : 'PARTIALLY_ALLOCATED';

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

    const audit: AuditEvent = {
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      action: 'INVENTORY_RESERVED',
      entityType: 'RESERVATION',
      entityId: reservation.id,
      summary: `Atomically reserved ${input.quantity} ${batch.category} from ${centre.name} for ${shelter.name}`,
      createdAt: now,
    };

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `CENTRE#${centre.id}`, SK: `INV#${batch.id}` },
                UpdateExpression:
                  'SET availableQuantity = availableQuantity - :qty, reservedQuantity = reservedQuantity + :qty, version = version + :one, updatedAt = :now',
                ConditionExpression:
                  'availableQuantity >= :qty AND version = :invVer',
                ExpressionAttributeValues: {
                  ':qty': input.quantity,
                  ':one': 1,
                  ':invVer': expectedInvVersion,
                  ':now': now,
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `SHELTER#${shelter.id}`, SK: `REQ#${req.id}` },
                UpdateExpression:
                  'SET quantityReserved = quantityReserved + :qty, #st = :st, version = version + :one, updatedAt = :now',
                ConditionExpression: 'version = :reqVer',
                ExpressionAttributeNames: { '#st': 'status' },
                ExpressionAttributeValues: {
                  ':qty': input.quantity,
                  ':st': nextReqStatus,
                  ':one': 1,
                  ':reqVer': expectedReqVersion,
                  ':now': now,
                },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  ...reservation,
                  entityType: 'RESERVATION',
                  PK: `RES#${reservation.id}`,
                  SK: 'METADATA',
                  GSI1PK: 'RESERVATIONS',
                  GSI1SK: `${now}#${reservation.id}`,
                  GSI2PK: `CENTRE#${centre.id}`,
                  GSI2SK: `RES#${reservation.id}`,
                },
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  ...delivery,
                  entityType: 'DELIVERY',
                  PK: `DELIVERY#${delivery.id}`,
                  SK: 'METADATA',
                  GSI1PK: 'DELIVERIES',
                  GSI1SK: `${now}#${delivery.id}`,
                  GSI2PK: delivery.volunteerId
                    ? `VOLUNTEER#${delivery.volunteerId}`
                    : 'UNASSIGNED',
                  GSI2SK: `DELIVERY#${delivery.id}`,
                },
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  ...audit,
                  entityType: 'AUDIT',
                  PK: `AUDIT#${now}#${audit.id}`,
                  SK: 'EVENT',
                  GSI1PK: 'AUDIT',
                  GSI1SK: `${now}#${audit.id}`,
                },
              },
            },
          ],
        })
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        throw new AppError(
          409,
          'CONFLICT_INSUFFICIENT_STOCK',
          'DynamoDB conditional transaction aborted due to concurrent stock modification or insufficient available units'
        );
      }
      throw err;
    }

    return {
      reservation,
      delivery,
      inventory: {
        ...batch,
        availableQuantity: batch.availableQuantity - input.quantity,
        reservedQuantity: batch.reservedQuantity + input.quantity,
        version: batch.version + 1,
        updatedAt: now,
      },
      requirement: {
        ...req,
        quantityReserved: nextReserved,
        status: nextReqStatus,
        version: req.version + 1,
        updatedAt: now,
      },
    };
  }

  async claimDeliveryAtomically(input: {
    deliveryId: string;
    volunteerId: string;
    volunteerName: string;
    expectedVersion?: number;
  }): Promise<DeliveryAssignment> {
    const delivery = await this.getDeliveryById(input.deliveryId);
    if (!delivery) {
      throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
    }
    const expectedVersion = input.expectedVersion ?? delivery.version;
    const now = new Date().toISOString();
    const auditId = `aud-${crypto.randomUUID().slice(0, 8)}`;

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `DELIVERY#${delivery.id}`, SK: 'METADATA' },
                UpdateExpression:
                  'SET volunteerId = :vid, volunteerName = :vname, #st = :assigned, GSI2PK = :gsi2, version = version + :one, updatedAt = :now',
                ConditionExpression:
                  '(attribute_not_exists(volunteerId) OR volunteerId = :nullVal) AND #st = :available AND version = :ev',
                ExpressionAttributeNames: { '#st': 'status' },
                ExpressionAttributeValues: {
                  ':vid': input.volunteerId,
                  ':vname': input.volunteerName,
                  ':assigned': 'ASSIGNED',
                  ':available': 'AVAILABLE',
                  ':nullVal': null,
                  ':gsi2': `VOLUNTEER#${input.volunteerId}`,
                  ':one': 1,
                  ':ev': expectedVersion,
                  ':now': now,
                },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  id: auditId,
                  actorUserId: input.volunteerId,
                  actorRole: 'VOLUNTEER',
                  action: 'ASSIGNMENT_CLAIMED',
                  entityType: 'DELIVERY',
                  entityId: delivery.id,
                  summary: `Volunteer ${input.volunteerName} claimed delivery ${delivery.id}`,
                  createdAt: now,
                  PK: `AUDIT#${now}#${auditId}`,
                  SK: 'EVENT',
                  GSI1PK: 'AUDIT',
                  GSI1SK: `${now}#${auditId}`,
                },
              },
            },
          ],
        })
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        throw new AppError(
          409,
          'CONFLICT_ALREADY_CLAIMED',
          'Assignment was already claimed by another volunteer'
        );
      }
      throw err;
    }

    return {
      ...delivery,
      volunteerId: input.volunteerId,
      volunteerName: input.volunteerName,
      status: 'ASSIGNED',
      version: delivery.version + 1,
      updatedAt: now,
    };
  }

  async attachDeliveryEvidence(input: {
    deliveryId: string;
    evidence: DeliveryEvidence;
    actorUserId: string;
    actorRole: UserRole;
  }): Promise<DeliveryAssignment> {
    const delivery = await this.getDeliveryById(input.deliveryId);
    if (!delivery) {
      throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
    }
    if (
      input.actorRole !== 'ADMIN' &&
      delivery.volunteerId !== input.actorUserId
    ) {
      throw new AppError(403, 'FORBIDDEN', 'Not assigned to this delivery');
    }
    const now = new Date().toISOString();
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `DELIVERY#${delivery.id}`, SK: 'METADATA' },
        UpdateExpression:
          'SET evidence = :ev, version = version + :one, updatedAt = :now',
        ExpressionAttributeValues: {
          ':ev': input.evidence,
          ':one': 1,
          ':now': now,
        },
      })
    );
    return {
      ...delivery,
      evidence: input.evidence,
      version: delivery.version + 1,
      updatedAt: now,
    };
  }

  async updateDeliveryProgress(input: {
    deliveryId: string;
    nextStatus: 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED';
    actorUserId: string;
    actorRole: UserRole;
    evidence?: DeliveryEvidence;
  }): Promise<DeliveryAssignment> {
    const delivery = await this.getDeliveryById(input.deliveryId);
    if (!delivery) {
      throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
    }
    if (
      input.actorRole !== 'ADMIN' &&
      delivery.volunteerId !== input.actorUserId
    ) {
      throw new AppError(403, 'FORBIDDEN', 'Not assigned to this delivery');
    }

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
          'Delivery verification evidence must be uploaded first'
        );
      }
    }

    const now = new Date().toISOString();
    const updated: DeliveryAssignment = {
      ...delivery,
      status: input.nextStatus,
      pickupConfirmedAt:
        input.nextStatus === 'PICKED_UP' ? now : delivery.pickupConfirmedAt,
      inTransitAt:
        input.nextStatus === 'IN_TRANSIT' ? now : delivery.inTransitAt,
      deliveredAt:
        input.nextStatus === 'DELIVERED' ? now : delivery.deliveredAt,
      evidence: nextEvidence,
      version: delivery.version + 1,
      updatedAt: now,
    };

    const auditId = `aud-${crypto.randomUUID().slice(0, 8)}`;
    const transactItems: NonNullable<
      ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']
    > = [
      {
        Update: {
          TableName: this.tableName,
          Key: { PK: `DELIVERY#${updated.id}`, SK: 'METADATA' },
          UpdateExpression:
            'SET #st = :st, pickupConfirmedAt = :pca, inTransitAt = :ita, deliveredAt = :da, evidence = :ev, version = :nv, updatedAt = :now',
          ConditionExpression: 'version = :evVer',
          ExpressionAttributeNames: { '#st': 'status' },
          ExpressionAttributeValues: {
            ':st': updated.status,
            ':pca': updated.pickupConfirmedAt,
            ':ita': updated.inTransitAt,
            ':da': updated.deliveredAt,
            ':ev': updated.evidence,
            ':nv': updated.version,
            ':evVer': delivery.version,
            ':now': now,
          },
        },
      },
      {
        Put: {
          TableName: this.tableName,
          Item: {
            id: auditId,
            actorUserId: input.actorUserId,
            actorRole: input.actorRole,
            action: `DELIVERY_${input.nextStatus}`,
            entityType: 'DELIVERY',
            entityId: updated.id,
            summary: `Delivery ${updated.id} updated to ${input.nextStatus}`,
            createdAt: now,
            entityTypeRecord: 'AUDIT',
            PK: `AUDIT#${now}#${auditId}`,
            SK: 'EVENT',
            GSI1PK: 'AUDIT',
            GSI1SK: `${now}#${auditId}`,
          },
        },
      },
    ];

    if (
      input.nextStatus === 'PICKED_UP' ||
      input.nextStatus === 'IN_TRANSIT'
    ) {
      const req = await this.getRequirementById(delivery.requirementId);
      if (req) {
        transactItems.push({
          Update: {
            TableName: this.tableName,
            Key: { PK: `SHELTER#${req.shelterId}`, SK: `REQ#${req.id}` },
            UpdateExpression:
              'SET #st = :st, version = version + :one, updatedAt = :now',
            ConditionExpression: 'version = :rv',
            ExpressionAttributeNames: { '#st': 'status' },
            ExpressionAttributeValues: {
              ':st': 'IN_TRANSIT',
              ':one': 1,
              ':rv': req.version,
              ':now': now,
            },
          },
        });
      }
    }

    try {
      await this.docClient.send(
        new TransactWriteCommand({ TransactItems: transactItems })
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        throw new AppError(
          409,
          'CONFLICT_OPTIMISTIC_LOCK',
          'Concurrent delivery update detected; please retry'
        );
      }
      throw err;
    }

    return updated;
  }

  async acknowledgeDeliveryAtomically(input: {
    deliveryId: string;
    actorUserId: string;
    actorRole: UserRole;
    notes?: string;
  }): Promise<AcknowledgeDeliveryResult> {
    const delivery = await this.getDeliveryById(input.deliveryId);
    if (!delivery) {
      throw new AppError(404, 'DELIVERY_NOT_FOUND', 'Delivery not found');
    }
    if (delivery.status !== 'DELIVERED') {
      throw new AppError(
        409,
        'INVALID_DELIVERY_STATE',
        'Delivery must be DELIVERED before acknowledgement'
      );
    }
    const resItem = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `RES#${delivery.reservationId}`, SK: 'METADATA' },
      })
    );
    const reservation = this.stripKeys<Reservation>(resItem.Item);
    const inventory = await this.getInventoryById(delivery.inventoryId);
    const requirement = await this.getRequirementById(delivery.requirementId);
    if (!reservation || !inventory || !requirement) {
      throw new AppError(
        404,
        'LINKED_RECORD_MISSING',
        'Linked records missing'
      );
    }

    const now = new Date().toISOString();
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

    const auditId = `aud-${crypto.randomUUID().slice(0, 8)}`;

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `DELIVERY#${delivery.id}`, SK: 'METADATA' },
                UpdateExpression:
                  'SET #st = :ack, acknowledgedAt = :now, acknowledgedByUserId = :uid, acknowledgementNotes = :notes, version = version + :one, updatedAt = :now',
                ConditionExpression: '#st = :deliv AND version = :dv',
                ExpressionAttributeNames: { '#st': 'status' },
                ExpressionAttributeValues: {
                  ':ack': 'ACKNOWLEDGED',
                  ':deliv': 'DELIVERED',
                  ':dv': delivery.version,
                  ':uid': input.actorUserId,
                  ':notes': input.notes ?? '',
                  ':one': 1,
                  ':now': now,
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `RES#${reservation.id}`, SK: 'METADATA' },
                UpdateExpression: 'SET #st = :consumed, updatedAt = :now',
                ConditionExpression: '#st = :resStatus',
                ExpressionAttributeNames: { '#st': 'status' },
                ExpressionAttributeValues: {
                  ':consumed': 'CONSUMED',
                  ':resStatus': 'RESERVED',
                  ':now': now,
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: {
                  PK: `CENTRE#${inventory.centreId}`,
                  SK: `INV#${inventory.id}`,
                },
                UpdateExpression:
                  'SET reservedQuantity = reservedQuantity - :qty, distributedQuantity = distributedQuantity + :qty, version = version + :one, updatedAt = :now',
                ConditionExpression: 'reservedQuantity >= :qty AND version = :iv',
                ExpressionAttributeValues: {
                  ':qty': delivery.quantity,
                  ':iv': inventory.version,
                  ':one': 1,
                  ':now': now,
                },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: {
                  PK: `SHELTER#${requirement.shelterId}`,
                  SK: `REQ#${requirement.id}`,
                },
                UpdateExpression:
                  'SET quantityReserved = :qr, quantityFulfilled = :qf, #st = :st, version = version + :one, updatedAt = :now',
                ConditionExpression: 'version = :rv',
                ExpressionAttributeNames: { '#st': 'status' },
                ExpressionAttributeValues: {
                  ':qr': nextReqReserved,
                  ':qf': nextReqFulfilled,
                  ':st': nextReqStatus,
                  ':rv': requirement.version,
                  ':one': 1,
                  ':now': now,
                },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  id: auditId,
                  actorUserId: input.actorUserId,
                  actorRole: input.actorRole,
                  action: 'DELIVERY_ACKNOWLEDGED',
                  entityType: 'DELIVERY',
                  entityId: delivery.id,
                  summary: `Shelter confirmed receipt of ${delivery.quantity} ${delivery.category} (${delivery.shelterName})`,
                  createdAt: now,
                  PK: `AUDIT#${now}#${auditId}`,
                  SK: 'EVENT',
                  GSI1PK: 'AUDIT',
                  GSI1SK: `${now}#${auditId}`,
                },
              },
            },
          ],
        })
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        throw new AppError(
          409,
          'CONFLICT_OPTIMISTIC_LOCK',
          'Concurrent delivery acknowledgement or inventory conflict detected'
        );
      }
      throw err;
    }

    return {
      delivery: {
        ...delivery,
        status: 'ACKNOWLEDGED',
        acknowledgedAt: now,
        acknowledgedByUserId: input.actorUserId,
        acknowledgementNotes: input.notes,
        version: delivery.version + 1,
        updatedAt: now,
      },
      reservation: {
        ...reservation,
        status: 'CONSUMED',
        updatedAt: now,
      },
      inventory: {
        ...inventory,
        reservedQuantity: inventory.reservedQuantity - delivery.quantity,
        distributedQuantity: inventory.distributedQuantity + delivery.quantity,
        version: inventory.version + 1,
        updatedAt: now,
      },
      requirement: {
        ...requirement,
        quantityReserved: nextReqReserved,
        quantityFulfilled: nextReqFulfilled,
        status: nextReqStatus,
        version: requirement.version + 1,
        updatedAt: now,
      },
    };
  }

  async listReservations(): Promise<Reservation[]> {
    return this.queryByGsi1<Reservation>('RESERVATIONS');
  }

  async getDeliveryById(id: string): Promise<DeliveryAssignment | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `DELIVERY#${id}`, SK: 'METADATA' },
      })
    );
    return this.stripKeys<DeliveryAssignment>(res.Item);
  }

  async listDeliveries(): Promise<DeliveryAssignment[]> {
    return this.queryByGsi1<DeliveryAssignment>('DELIVERIES');
  }

  async addAuditEvent(event: AuditEvent): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...event,
          recordType: 'AUDIT',
          PK: `AUDIT#${event.createdAt}#${event.id}`,
          SK: 'EVENT',
          GSI1PK: 'AUDIT',
          GSI1SK: `${event.createdAt}#${event.id}`,
        },
      })
    );
  }

  async listAuditEvents(limit = 100): Promise<AuditEvent[]> {
    return this.queryByGsi1<AuditEvent>('AUDIT', limit);
  }

  async saveNotification(notification: OperationalNotification): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...notification,
          entityType: 'NOTIFICATION',
          PK: `NOTIF#${notification.createdAt}#${notification.id}`,
          SK: 'ALERT',
          GSI1PK: 'NOTIFICATIONS',
          GSI1SK: `${notification.createdAt}#${notification.id}`,
        },
      })
    );
  }

  async listNotifications(limit = 50): Promise<OperationalNotification[]> {
    return this.queryByGsi1<OperationalNotification>('NOTIFICATIONS', limit);
  }
}
