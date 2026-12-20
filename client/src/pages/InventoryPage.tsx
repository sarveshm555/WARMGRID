import { useEffect, useState, type FormEvent } from 'react';
import { Boxes, Building, Plus, RefreshCw } from 'lucide-react';
import {
  AlertBanner,
  Card,
  PageFrame,
  StatusBadge,
} from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  formatCategory,
  formatDateTime,
  statusBadgeTone,
  SUPPLY_CATEGORIES,
} from '../lib/format';
import type {
  CollectionCentre,
  DeliveryAssignment,
  InventoryBatch,
  ItemCondition,
  Reservation,
  SupplyCategory,
} from '../types';

export function InventoryPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('ADMIN', 'COLLECTION_MANAGER');

  const [centres, setCentres] = useState<CollectionCentre[]>([]);
  const [inventory, setInventory] = useState<InventoryBatch[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<'stock' | 'centres' | 'reservations' | 'distributed'>('stock');

  // New centre form
  const [showCentreForm, setShowCentreForm] = useState(false);
  const [cName, setCName] = useState('');
  const [cCity, setCCity] = useState('New Delhi');
  const [cAddress, setCAddress] = useState('');
  const [cLat, setCLat] = useState('28.6304');
  const [cLng, setCLng] = useState('77.2772');

  // New donation batch form
  const [showBatchForm, setShowBatchForm] = useState(false);
  const [bCentreId, setBCentreId] = useState('');
  const [bCategory, setBCategory] = useState<SupplyCategory>('BLANKETS');
  const [bItemName, setBItemName] = useState('');
  const [bCondition, setBCondition] = useState<ItemCondition>('NEW');
  const [bQty, setBQty] = useState('50');
  const [bDonor, setBDonor] = useState('Winter Citizen Drive');

  const loadData = async () => {
    setLoading(true);
    try {
      const [cRes, iRes, rRes, dRes] = await Promise.all([
        apiRequest<{ centres: CollectionCentre[] }>('/inventory/centres'),
        apiRequest<{ inventory: InventoryBatch[] }>('/inventory'),
        apiRequest<{ reservations: Reservation[] }>('/inventory/reservations'),
        apiRequest<{ deliveries: DeliveryAssignment[] }>('/deliveries'),
      ]);
      setCentres(cRes.centres);
      setInventory(iRes.inventory);
      setReservations(rRes.reservations);
      setDeliveries(dRes.deliveries.filter((d) => d.status === 'ACKNOWLEDGED'));
      if (cRes.centres.length > 0 && !bCentreId) {
        setBCentreId(cRes.centres[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateCentre = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/inventory/centres', {
        method: 'POST',
        body: JSON.stringify({
          name: cName,
          city: cCity,
          address: cAddress,
          latitude: Number(cLat),
          longitude: Number(cLng),
          operatingHours: '08:00 - 21:00 IST',
        }),
      });
      setShowCentreForm(false);
      setCName('');
      setCAddress('');
      setNotice('Registered collection centre successfully.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create collection centre'
      );
    }
  };

  const handleCreateBatch = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/inventory', {
        method: 'POST',
        body: JSON.stringify({
          centreId: bCentreId,
          category: bCategory,
          itemName: bItemName,
          condition: bCondition,
          quantity: Number(bQty),
          unitWeightKg: 2.0,
          donorLabel: bDonor,
        }),
      });
      setShowBatchForm(false);
      setBItemName('');
      setNotice('Logged new winter donation batch into inventory.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add donation');
    }
  };

  const handleAdjustStock = async (batch: InventoryBatch, delta: number) => {
    setError(null);
    try {
      await apiRequest(`/inventory/${batch.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          deltaAvailable: delta,
          expectedVersion: batch.version,
        }),
      });
      setNotice(
        `Adjusted ${batch.itemName} stock by ${delta > 0 ? `+${delta}` : delta} (optimistic lock v${batch.version} -> v${batch.version + 1}).`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to adjust inventory'
      );
    }
  };

  return (
    <PageFrame
      title="Donation Inventory & Collection Centres"
      subtitle="Track verified donation batches, item condition grades, active reservations, and completed distributions."
      actions={
        canManage && (
          <>
            <button
              type="button"
              onClick={() => setShowBatchForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              <Plus className="h-4 w-4" />
              Log Donation Stock
            </button>
            <button
              type="button"
              onClick={() => setShowCentreForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Building className="h-4 w-4" />
              Register Centre
            </button>
          </>
        )
      }
    >
      {error && (
        <AlertBanner
          tone="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}
      {notice && (
        <AlertBanner
          tone="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      )}
      {!canManage && (
        <AlertBanner
          tone="info"
          message="Read-only inventory view. Sign in as a Collection Manager or Administrator to register hubs, log donations, or adjust quantities."
        />
      )}

      {showCentreForm && canManage && (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Register Collection Centre
          </h2>
          <form
            onSubmit={handleCreateCentre}
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Collection Hub Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
            />
            <input
              required
              value={cCity}
              onChange={(e) => setCCity(e.target.value)}
              placeholder="City"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              step="0.0001"
              value={cLat}
              onChange={(e) => setCLat(e.target.value)}
              placeholder="Latitude"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              step="0.0001"
              value={cLng}
              onChange={(e) => setCLng(e.target.value)}
              placeholder="Longitude"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={cAddress}
              onChange={(e) => setCAddress(e.target.value)}
              placeholder="Full Address"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-3"
            />
            <div className="flex items-center gap-2 lg:col-span-2">
              <button
                type="submit"
                className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white"
              >
                Save Centre
              </button>
              <button
                type="button"
                onClick={() => setShowCentreForm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
            </div>
          </form>
        </Card>
      )}

      {showBatchForm && canManage && (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Log Incoming Winter Donation Batch
          </h2>
          <form
            onSubmit={handleCreateBatch}
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-6"
          >
            <select
              value={bCentreId}
              onChange={(e) => setBCentreId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
            >
              {centres.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.city})
                </option>
              ))}
            </select>
            <select
              value={bCategory}
              onChange={(e) => setBCategory(e.target.value as SupplyCategory)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {SUPPLY_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={bCondition}
              onChange={(e) => setBCondition(e.target.value as ItemCondition)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="NEW">NEW</option>
              <option value="EXCELLENT">EXCELLENT</option>
              <option value="GOOD">GOOD</option>
              <option value="FAIR">FAIR</option>
            </select>
            <input
              type="number"
              min={1}
              required
              value={bQty}
              onChange={(e) => setBQty(e.target.value)}
              placeholder="Quantity"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={bItemName}
              onChange={(e) => setBItemName(e.target.value)}
              placeholder="Item Name (e.g. Heavy Wool Blankets)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-3"
            />
            <input
              required
              value={bDonor}
              onChange={(e) => setBDonor(e.target.value)}
              placeholder="Donor Drive / Organization"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
            />
            <button
              type="submit"
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white"
            >
              Add Batch
            </button>
          </form>
        </Card>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            ['stock', `Inventory Batches (${inventory.length})`],
            ['centres', `Collection Centres (${centres.length})`],
            ['reservations', `Reservations (${reservations.length})`],
            ['distributed', `Completed Distributions (${deliveries.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
              tab === id
                ? 'bg-brand-700 text-white'
                : 'text-slate-600 hover:bg-slate-200/60'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <Card className="p-6 text-sm text-slate-500">Loading stock state...</Card>
      ) : tab === 'stock' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Item & Batch</th>
                  <th className="px-4 py-3">Collection Centre</th>
                  <th className="px-4 py-3">Condition</th>
                  <th className="px-4 py-3 text-right">Available</th>
                  <th className="px-4 py-3 text-right">Reserved</th>
                  <th className="px-4 py-3 text-right">Distributed</th>
                  <th className="px-4 py-3 text-right">Lock</th>
                  {canManage && (
                    <th className="px-4 py-3 text-right">Quick Adjust</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {inventory.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Boxes className="h-4 w-4 text-brand-600" />
                        <span className="font-semibold text-slate-900">
                          {b.itemName}
                        </span>
                        {b.isSimulated && (
                          <StatusBadge tone="amber">SIMULATED</StatusBadge>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {formatCategory(b.category)} · {b.donorLabel}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {b.centreName}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge tone="blue">{b.condition}</StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                      {b.availableQuantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-sky-700">
                      {b.reservedQuantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {b.distributedQuantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500">
                      v{b.version}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleAdjustStock(b, 5)}
                            className="rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            +5
                          </button>
                          <button
                            type="button"
                            disabled={b.availableQuantity < 5}
                            onClick={() => handleAdjustStock(b, -5)}
                            className="rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          >
                            -5
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'centres' ? (
        <div className="grid gap-4 md:grid-cols-3">
          {centres.map((c) => (
            <Card key={c.id} className="p-5">
              <div className="flex items-start justify-between">
                <h3 className="font-semibold text-slate-900">{c.name}</h3>
                {c.isSimulated && <StatusBadge tone="amber">SIMULATED</StatusBadge>}
              </div>
              <p className="mt-1 text-xs text-slate-600">{c.address}</p>
              <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                <span>{c.city}</span>
                <span>{c.operatingHours}</span>
              </div>
            </Card>
          ))}
        </div>
      ) : tab === 'reservations' ? (
        <Card className="overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Reservation ID</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3 text-right">Quantity</th>
                <th className="px-4 py-3 text-right">Match Score</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {reservations.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono text-xs">{r.id}</td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-semibold text-slate-900">
                      {r.centreName}
                    </span>{' '}
                    → {r.shelterName}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">
                    {r.quantity} {r.category}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-brand-700">
                    {r.allocationScore}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={statusBadgeTone(r.status)}>
                      {r.status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDateTime(r.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Delivery</th>
                <th className="px-4 py-3">Origin → Shelter</th>
                <th className="px-4 py-3 text-right">Delivered</th>
                <th className="px-4 py-3">Acknowledged At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {deliveries.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-mono text-xs">{d.id}</td>
                  <td className="px-4 py-3 text-xs">
                    {d.centreName} →{' '}
                    <span className="font-semibold">{d.shelterName}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                    {d.quantity} {d.category}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatDateTime(d.acknowledgedAt)}
                  </td>
                </tr>
              ))}
              {deliveries.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">
                    <RefreshCw className="mx-auto mb-1 h-4 w-4 text-slate-400" />
                    No completed distributions yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </PageFrame>
  );
}
