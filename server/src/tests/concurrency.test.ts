import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { LocalRepository } from '../db/localRepository.js';
import { buildSimulatedDemoSnapshot } from '../db/seed.js';
import { signLocalToken } from '../middleware/auth.js';

describe('Concurrency Protection & Atomic Locking', () => {
  let repo: LocalRepository;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let vol1Token: string;
  let vol2Token: string;

  beforeEach(async () => {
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
    vol1Token = signLocalToken({
      sub: 'usr-vol-01',
      email: 'volunteer@warmgrid.org',
      name: 'Rohan Verma',
      role: 'VOLUNTEER',
    });
    vol2Token = signLocalToken({
      sub: 'usr-vol-02',
      email: 'ananya.vol@warmgrid.org',
      name: 'Ananya Singh',
      role: 'VOLUNTEER',
    });
  });

  it('prevents overselling when two concurrent reservations race for limited stock', async () => {
    const centreRes = await request(app)
      .post('/api/inventory/centres')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Race Test Depot',
        city: 'New Delhi',
        address: 'Zone 1 Depot',
        latitude: 28.61,
        longitude: 77.22,
        operatingHours: '24x7',
      });
    expect(centreRes.status).toBe(201);
    const centreId = centreRes.body.centre.id;

    const invRes = await request(app)
      .post('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        centreId,
        category: 'BLANKETS',
        itemName: 'Race Blankets',
        condition: 'NEW',
        quantity: 50,
        unitWeightKg: 2,
        donorLabel: 'Race Donor',
      });
    expect(invRes.status).toBe(201);
    const inv = invRes.body.batch;

    const shelterRes = await request(app)
      .post('/api/shelters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Race Shelter A',
        city: 'New Delhi',
        address: 'Block A',
        latitude: 28.62,
        longitude: 77.23,
        capacity: 100,
        currentOccupancy: 80,
        contactName: 'Coord A',
      });
    const shelterId = shelterRes.body.shelter.id;

    const req1Res = await request(app)
      .post('/api/shelters/requirements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        shelterId,
        category: 'BLANKETS',
        quantityRequested: 30,
        urgency: 'CRITICAL',
      });
    const req2Res = await request(app)
      .post('/api/shelters/requirements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        shelterId,
        category: 'BLANKETS',
        quantityRequested: 30,
        urgency: 'HIGH',
      });

    // Fire two concurrent reservations of 30 blankets each from the same 50-unit batch
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/allocations/reserve')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          inventoryId: inv.id,
          requirementId: req1Res.body.requirement.id,
          quantity: 30,
          expectedInventoryVersion: inv.version,
        }),
      request(app)
        .post('/api/allocations/reserve')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          inventoryId: inv.id,
          requirementId: req2Res.body.requirement.id,
          quantity: 30,
          expectedInventoryVersion: inv.version,
        }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const latestBatch = await repo.getInventoryById(inv.id);
    expect(latestBatch?.availableQuantity).toBe(20);
    expect(latestBatch?.reservedQuantity).toBe(30);
    expect(latestBatch?.totalQuantity).toBe(50);
  });

  it('prevents duplicate volunteer assignment claims under concurrent requests', async () => {
    // del-seed-02 is seeded as AVAILABLE with volunteerId = null
    const [c1, c2] = await Promise.all([
      request(app)
        .post('/api/volunteers/assignments/del-seed-02/claim')
        .set('Authorization', `Bearer ${vol1Token}`)
        .send({ expectedVersion: 1 }),
      request(app)
        .post('/api/volunteers/assignments/del-seed-02/claim')
        .set('Authorization', `Bearer ${vol2Token}`)
        .send({ expectedVersion: 1 }),
    ]);

    const statuses = [c1.status, c2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const updated = await repo.getDeliveryById('del-seed-02');
    expect(updated?.status).toBe('ASSIGNED');
    expect(updated?.volunteerId).toBeTruthy();
  });
});
