import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { config } from '../config/env.js';
import { LocalRepository } from '../db/localRepository.js';
import { buildSimulatedDemoSnapshot } from '../db/seed.js';
import { signLocalToken } from '../middleware/auth.js';

describe('Complete 13-Step End-to-End Winter Relief Workflow', () => {
  let repo: LocalRepository;
  let app: ReturnType<typeof createApp>;
  let uploadTmpDir: string;
  let originalUploadDir: string;

  let managerToken: string;
  let shelterToken: string;
  let volunteerToken: string;
  let adminToken: string;

  beforeAll(async () => {
    uploadTmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'warmgrid-test-uploads-'));
    originalUploadDir = config.localUploadDir;
    config.localUploadDir = uploadTmpDir;

    repo = new LocalRepository({ persistToDisk: false });
    await repo.init();
    await repo.resetAndSeed(buildSimulatedDemoSnapshot());
    app = createApp(repo);

    adminToken = signLocalToken({
      sub: 'usr-admin-01',
      email: 'admin@warmgrid.org',
      name: 'Meera Kapoor',
      role: 'ADMIN',
    });
    managerToken = signLocalToken({
      sub: 'usr-centre-01',
      email: 'centre@warmgrid.org',
      name: 'Priya Nair',
      role: 'COLLECTION_MANAGER',
    });
    shelterToken = signLocalToken({
      sub: 'usr-shelter-01',
      email: 'shelter@warmgrid.org',
      name: 'Aarav Sharma',
      role: 'SHELTER_COORDINATOR',
    });
    volunteerToken = signLocalToken({
      sub: 'usr-vol-01',
      email: 'volunteer@warmgrid.org',
      name: 'Rohan Verma',
      role: 'VOLUNTEER',
    });
  });

  afterAll(async () => {
    config.localUploadDir = originalUploadDir;
    await fs.rm(uploadTmpDir, { recursive: true, force: true });
  });

  it('executes steps 1 through 13 cleanly with zero overselling and accurate final state', async () => {
    // 1. Register a collection centre
    const centreRes = await request(app)
      .post('/api/inventory/centres')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        name: 'East Delhi Relief Depot',
        city: 'New Delhi',
        address: 'Laxmi Nagar Civic Complex',
        latitude: 28.6304,
        longitude: 77.2772,
        operatingHours: '07:00 - 22:00 IST',
      });
    expect(centreRes.status).toBe(201);
    const centreId = centreRes.body.centre.id;

    // 2. Add 50 blankets
    const invRes = await request(app)
      .post('/api/inventory')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        centreId,
        category: 'BLANKETS',
        itemName: 'E2E Heavy Wool Blankets',
        condition: 'NEW',
        quantity: 50,
        unitWeightKg: 2.3,
        donorLabel: 'Hackathon Verification Batch',
      });
    expect(invRes.status).toBe(201);
    const inventoryId = invRes.body.batch.id;
    expect(invRes.body.batch.availableQuantity).toBe(50);

    // 3. Register a shelter requesting 30 blankets
    const shelterRes = await request(app)
      .post('/api/shelters')
      .set('Authorization', `Bearer ${shelterToken}`)
      .send({
        name: 'Mayur Vihar Winter Shelter',
        city: 'New Delhi',
        address: 'Phase 1 Community Grounds',
        latitude: 28.6091,
        longitude: 77.2943,
        capacity: 120,
        currentOccupancy: 95,
        contactName: 'Aarav Sharma',
      });
    expect(shelterRes.status).toBe(201);
    const shelterId = shelterRes.body.shelter.id;

    const reqRes = await request(app)
      .post('/api/shelters/requirements')
      .set('Authorization', `Bearer ${shelterToken}`)
      .send({
        shelterId,
        category: 'BLANKETS',
        quantityRequested: 30,
        urgency: 'CRITICAL',
        notes: 'Cold-wave verification test',
      });
    expect(reqRes.status).toBe(201);
    const requirementId = reqRes.body.requirement.id;

    // 4. Generate an allocation recommendation
    const recRes = await request(app)
      .get('/api/allocations/recommendations')
      .query({ requirementId })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(recRes.status).toBe(200);
    const rec = recRes.body.recommendations.find(
      (r: { inventoryId: string }) => r.inventoryId === inventoryId
    );
    expect(rec).toBeDefined();
    expect(rec.recommendedQuantity).toBe(30);
    expect(rec.breakdown.totalScore).toBeGreaterThan(70);

    // 6. Reserve the required inventory (30 blankets)
    const reserveRes = await request(app)
      .post('/api/allocations/reserve')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        inventoryId,
        requirementId,
        quantity: 30,
        expectedInventoryVersion: invRes.body.batch.version,
      });
    expect(reserveRes.status).toBe(201);
    const deliveryId = reserveRes.body.delivery.id;
    expect(reserveRes.body.inventory.availableQuantity).toBe(20);
    expect(reserveRes.body.inventory.reservedQuantity).toBe(30);

    // 5. Assign / claim a volunteer for the delivery
    const claimRes = await request(app)
      .post(`/api/volunteers/assignments/${deliveryId}/claim`)
      .set('Authorization', `Bearer ${volunteerToken}`)
      .send({ expectedVersion: 1 });
    expect(claimRes.status).toBe(200);
    expect(claimRes.body.assignment.status).toBe('ASSIGNED');

    // 7 & 8. Attempt a competing reservation for 30 more blankets from the same batch (only 20 left)
    const rivalReqRes = await request(app)
      .post('/api/shelters/requirements')
      .set('Authorization', `Bearer ${shelterToken}`)
      .send({
        shelterId,
        category: 'BLANKETS',
        quantityRequested: 30,
        urgency: 'HIGH',
      });
    const competingReserveRes = await request(app)
      .post('/api/allocations/reserve')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        inventoryId,
        requirementId: rivalReqRes.body.requirement.id,
        quantity: 30,
      });
    expect(competingReserveRes.status).toBe(409);
    expect(competingReserveRes.body.error.code).toBe('CONFLICT_INSUFFICIENT_STOCK');

    // 9. Confirm pickup
    const pickupRes = await request(app)
      .post(`/api/deliveries/${deliveryId}/pickup`)
      .set('Authorization', `Bearer ${volunteerToken}`);
    expect(pickupRes.status).toBe(200);
    expect(pickupRes.body.delivery.status).toBe('PICKED_UP');

    // 10. Upload delivery evidence
    const fakePng = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const urlRes = await request(app)
      .post(`/api/deliveries/${deliveryId}/evidence-url`)
      .set('Authorization', `Bearer ${volunteerToken}`)
      .send({
        fileName: 'handover-proof.png',
        contentType: 'image/png',
        sizeBytes: fakePng.byteLength,
      });
    expect(urlRes.status).toBe(200);
    expect(urlRes.body.storageMode).toBe('local-verified-store');

    const uploadPutRes = await request(app)
      .put(urlRes.body.uploadUrl)
      .set('Authorization', `Bearer ${volunteerToken}`)
      .set('Content-Type', 'image/png')
      .send(fakePng);
    expect(uploadPutRes.status).toBe(200);

    const recordEvRes = await request(app)
      .post(`/api/deliveries/${deliveryId}/evidence`)
      .set('Authorization', `Bearer ${volunteerToken}`)
      .send({
        objectKey: urlRes.body.objectKey,
        fileName: 'handover-proof.png',
        contentType: 'image/png',
        sizeBytes: fakePng.byteLength,
        url: uploadPutRes.body.retrievalUrl,
        notes: 'Delivered directly to night shelter warden',
      });
    expect(recordEvRes.status).toBe(200);
    expect(recordEvRes.body.delivery.evidence.fileName).toBe('handover-proof.png');

    // 11. Confirm delivery & shelter acknowledgement
    const deliverRes = await request(app)
      .post(`/api/deliveries/${deliveryId}/deliver`)
      .set('Authorization', `Bearer ${volunteerToken}`);
    expect(deliverRes.status).toBe(200);
    expect(deliverRes.body.delivery.status).toBe('DELIVERED');

    const ackRes = await request(app)
      .post(`/api/deliveries/${deliveryId}/acknowledge`)
      .set('Authorization', `Bearer ${shelterToken}`)
      .send({ notes: 'Counted 30 blankets in good condition' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.delivery.status).toBe('ACKNOWLEDGED');

    // 12. Verify updated inventory
    const invCheck = await repo.getInventoryById(inventoryId);
    expect(invCheck?.availableQuantity).toBe(20);
    expect(invCheck?.reservedQuantity).toBe(0);
    expect(invCheck?.distributedQuantity).toBe(30);
    expect(invCheck?.totalQuantity).toBe(50);

    // 13. Verify the shelter's remaining demand
    const reqCheck = await repo.getRequirementById(requirementId);
    expect(reqCheck?.quantityRequested).toBe(30);
    expect(reqCheck?.quantityReserved).toBe(0);
    expect(reqCheck?.quantityFulfilled).toBe(30);
    expect(reqCheck?.status).toBe('FULFILLED');
  });
});
