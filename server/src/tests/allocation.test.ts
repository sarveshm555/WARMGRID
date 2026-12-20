import { describe, expect, it } from 'vitest';
import {
  classifyPriority,
  generateAllocationRecommendations,
  haversineDistanceKm,
} from '../services/allocationEngine.js';
import type {
  CollectionCentre,
  InventoryBatch,
  PublicUser,
  ShelterRequirement,
} from '../types/domain.js';

describe('Deterministic Allocation Engine (Module E)', () => {
  const centres: CollectionCentre[] = [
    {
      id: 'ctr-near',
      name: 'Near Hub',
      city: 'New Delhi',
      address: 'Connaught Place',
      latitude: 28.6315,
      longitude: 77.2167,
      managerUserId: 'u1',
      operatingHours: '08:00-20:00',
      isSimulated: false,
      createdAt: '2026-12-19T00:00:00Z',
      updatedAt: '2026-12-19T00:00:00Z',
    },
    {
      id: 'ctr-far',
      name: 'Far Hub',
      city: 'Chandigarh',
      address: 'Sector 17',
      latitude: 30.7333,
      longitude: 76.7794,
      managerUserId: 'u1',
      operatingHours: '08:00-20:00',
      isSimulated: false,
      createdAt: '2026-12-19T00:00:00Z',
      updatedAt: '2026-12-19T00:00:00Z',
    },
  ];

  const volunteers: PublicUser[] = [
    {
      id: 'vol-1',
      name: 'Vol One',
      email: 'v1@warmgrid.org',
      role: 'VOLUNTEER',
      city: 'New Delhi',
      active: true,
      isSimulated: false,
      createdAt: '2026-12-19T00:00:00Z',
    },
    {
      id: 'vol-2',
      name: 'Vol Two',
      email: 'v2@warmgrid.org',
      role: 'VOLUNTEER',
      city: 'New Delhi',
      active: true,
      isSimulated: false,
      createdAt: '2026-12-19T00:00:00Z',
    },
  ];

  it('computes accurate Haversine distances and priority classes', () => {
    const d = haversineDistanceKm(28.6315, 77.2167, 28.6675, 77.2282);
    expect(d).toBeGreaterThan(3.5);
    expect(d).toBeLessThan(5);
    expect(classifyPriority(85)).toBe('P1_IMMEDIATE');
    expect(classifyPriority(65)).toBe('P2_HIGH');
    expect(classifyPriority(42)).toBe('P3_STANDARD');
    expect(classifyPriority(25)).toBe('P4_DEFERRED');
  });

  it('prioritizes nearby urgent matches and sums breakdown deterministically', () => {
    const requirements: ShelterRequirement[] = [
      {
        id: 'req-crit',
        shelterId: 'shl-1',
        shelterName: 'Yamuna Shelter',
        category: 'BLANKETS',
        quantityRequested: 30,
        quantityReserved: 0,
        quantityFulfilled: 0,
        urgency: 'CRITICAL',
        location: {
          city: 'New Delhi',
          address: 'Yamuna Bank',
          latitude: 28.6675,
          longitude: 77.2282,
        },
        status: 'OPEN',
        version: 1,
        isSimulated: false,
        createdAt: '2026-12-19T10:00:00Z',
        updatedAt: '2026-12-19T10:00:00Z',
      },
      {
        id: 'req-low',
        shelterId: 'shl-2',
        shelterName: 'Low Priority Camp',
        category: 'BLANKETS',
        quantityRequested: 20,
        quantityReserved: 0,
        quantityFulfilled: 0,
        urgency: 'LOW',
        location: {
          city: 'New Delhi',
          address: 'Outer Zone',
          latitude: 28.6675,
          longitude: 77.2282,
        },
        status: 'OPEN',
        version: 1,
        isSimulated: false,
        createdAt: '2026-12-19T10:00:00Z',
        updatedAt: '2026-12-19T10:00:00Z',
      },
    ];

    const inventory: InventoryBatch[] = [
      {
        id: 'inv-near',
        centreId: 'ctr-near',
        centreName: 'Near Hub',
        category: 'BLANKETS',
        itemName: 'Thermal Blanket',
        condition: 'NEW',
        totalQuantity: 50,
        availableQuantity: 50,
        reservedQuantity: 0,
        distributedQuantity: 0,
        unitWeightKg: 2.0,
        donorLabel: 'Drive A',
        version: 1,
        isSimulated: false,
        createdAt: '2026-12-19T09:00:00Z',
        updatedAt: '2026-12-19T09:00:00Z',
      },
      {
        id: 'inv-far',
        centreId: 'ctr-far',
        centreName: 'Far Hub',
        category: 'BLANKETS',
        itemName: 'Thermal Blanket',
        condition: 'FAIR',
        totalQuantity: 50,
        availableQuantity: 50,
        reservedQuantity: 0,
        distributedQuantity: 0,
        unitWeightKg: 2.0,
        donorLabel: 'Drive B',
        version: 1,
        isSimulated: false,
        createdAt: '2026-12-19T09:00:00Z',
        updatedAt: '2026-12-19T09:00:00Z',
      },
    ];

    const recs = generateAllocationRecommendations({
      requirements,
      inventory,
      centres,
      volunteers,
    });

    expect(recs.length).toBe(4);
    expect(recs[0].requirementId).toBe('req-crit');
    expect(recs[0].inventoryId).toBe('inv-near');
    expect(recs[0].recommendedQuantity).toBe(30);
    expect(recs[0].priority).toBe('P1_IMMEDIATE');

    const b = recs[0].breakdown;
    expect(
      Math.round(
        (b.urgencyPoints +
          b.proximityPoints +
          b.sufficiencyPoints +
          b.volunteerPoints) *
          10
      ) / 10
    ).toBe(b.totalScore);
  });
});
