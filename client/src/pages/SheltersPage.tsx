import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Check, Edit3, Plus, ShieldCheck } from 'lucide-react';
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
  urgencyBadgeTone,
} from '../lib/format';
import type {
  DeliveryAssignment,
  Shelter,
  ShelterRequirement,
  SupplyCategory,
  UrgencyLevel,
} from '../types';

export function SheltersPage() {
  const { hasRole } = useAuth();
  const canEdit = hasRole('ADMIN', 'SHELTER_COORDINATOR');

  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [requirements, setRequirements] = useState<ShelterRequirement[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<'requirements' | 'shelters' | 'deliveries'>(
    'requirements'
  );

  // New shelter form
  const [showShelterForm, setShowShelterForm] = useState(false);
  const [shName, setShName] = useState('');
  const [shCity, setShCity] = useState('New Delhi');
  const [shAddress, setShAddress] = useState('');
  const [shLat, setShLat] = useState('28.6139');
  const [shLng, setShLng] = useState('77.2090');
  const [shCapacity, setShCapacity] = useState('120');
  const [shOccupancy, setShOccupancy] = useState('95');
  const [shContact, setShContact] = useState('');

  // New requirement form
  const [showReqForm, setShowReqForm] = useState(false);
  const [reqShelterId, setReqShelterId] = useState('');
  const [reqCategory, setReqCategory] = useState<SupplyCategory>('BLANKETS');
  const [reqQuantity, setReqQuantity] = useState('30');
  const [reqUrgency, setReqUrgency] = useState<UrgencyLevel>('CRITICAL');
  const [reqNotes, setReqNotes] = useState('');

  // Inline edit requirement
  const [editingReq, setEditingReq] = useState<ShelterRequirement | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editUrgency, setEditUrgency] = useState<UrgencyLevel>('HIGH');

  const loadData = async () => {
    setLoading(true);
    try {
      const [sRes, rRes, dRes] = await Promise.all([
        apiRequest<{ shelters: Shelter[] }>('/shelters'),
        apiRequest<{ requirements: ShelterRequirement[] }>(
          '/shelters/requirements'
        ),
        apiRequest<{ deliveries: DeliveryAssignment[] }>('/deliveries'),
      ]);
      setShelters(sRes.shelters);
      setRequirements(rRes.requirements);
      setDeliveries(dRes.deliveries);
      if (sRes.shelters.length > 0 && !reqShelterId) {
        setReqShelterId(sRes.shelters[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load shelters');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateShelter = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/shelters', {
        method: 'POST',
        body: JSON.stringify({
          name: shName,
          city: shCity,
          address: shAddress,
          latitude: Number(shLat),
          longitude: Number(shLng),
          capacity: Number(shCapacity),
          currentOccupancy: Number(shOccupancy),
          contactName: shContact,
        }),
      });
      setShowShelterForm(false);
      setShName('');
      setShAddress('');
      setShContact('');
      setNotice('Registered new winter shelter successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shelter');
    }
  };

  const handleCreateRequirement = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/shelters/requirements', {
        method: 'POST',
        body: JSON.stringify({
          shelterId: reqShelterId,
          category: reqCategory,
          quantityRequested: Number(reqQuantity),
          urgency: reqUrgency,
          notes: reqNotes || undefined,
        }),
      });
      setShowReqForm(false);
      setReqNotes('');
      setNotice('Submitted shelter winter supply requirement.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to submit requirement'
      );
    }
  };

  const handleUpdateRequirement = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingReq) return;
    setError(null);
    try {
      await apiRequest(`/shelters/requirements/${editingReq.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          quantityRequested: Number(editQty),
          urgency: editUrgency,
        }),
      });
      setEditingReq(null);
      setNotice('Updated requirement quantity & urgency.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update requirement'
      );
    }
  };

  const handleAcknowledgeDelivery = async (deliveryId: string) => {
    setError(null);
    try {
      await apiRequest(`/deliveries/${deliveryId}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({
          notes: 'Confirmed receipt at shelter portal',
        }),
      });
      setNotice('Delivery receipt acknowledged! Inventory & fulfillment updated.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to confirm delivery'
      );
    }
  };

  return (
    <PageFrame
      title="Shelter Management & Requirements"
      subtitle="Register winter shelters, submit urgent supply requests, and confirm incoming deliveries."
      actions={
        canEdit && (
          <>
            <button
              type="button"
              onClick={() => setShowReqForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              <Plus className="h-4 w-4" />
              Submit Requirement
            </button>
            <button
              type="button"
              onClick={() => setShowShelterForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Building2 className="h-4 w-4" />
              Register Shelter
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
      {!canEdit && (
        <AlertBanner
          tone="info"
          message="Viewing in read-only mode. Sign in as a Shelter Coordinator or Administrator to register shelters, edit requirements, or confirm receipts."
        />
      )}

      {showShelterForm && canEdit && (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Register New Winter Shelter
          </h2>
          <form
            onSubmit={handleCreateShelter}
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <input
              required
              value={shName}
              onChange={(e) => setShName(e.target.value)}
              placeholder="Shelter Organization Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={shCity}
              onChange={(e) => setShCity(e.target.value)}
              placeholder="City"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={shAddress}
              onChange={(e) => setShAddress(e.target.value)}
              placeholder="Full Street Address"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              required
              type="number"
              step="0.0001"
              value={shLat}
              onChange={(e) => setShLat(e.target.value)}
              placeholder="Latitude"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              step="0.0001"
              value={shLng}
              onChange={(e) => setShLng(e.target.value)}
              placeholder="Longitude"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              min={5}
              value={shCapacity}
              onChange={(e) => setShCapacity(e.target.value)}
              placeholder="Bed Capacity"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              min={0}
              value={shOccupancy}
              onChange={(e) => setShOccupancy(e.target.value)}
              placeholder="Current Occupancy"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={shContact}
              onChange={(e) => setShContact(e.target.value)}
              placeholder="Coordinator Contact Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            />
            <div className="flex items-center gap-2 sm:col-span-2">
              <button
                type="submit"
                className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
              >
                Save Shelter
              </button>
              <button
                type="button"
                onClick={() => setShowShelterForm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
            </div>
          </form>
        </Card>
      )}

      {showReqForm && canEdit && (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Submit Winter Supply Requirement
          </h2>
          <form
            onSubmit={handleCreateRequirement}
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <select
              value={reqShelterId}
              onChange={(e) => setReqShelterId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
            >
              {shelters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.city})
                </option>
              ))}
            </select>
            <select
              value={reqCategory}
              onChange={(e) => setReqCategory(e.target.value as SupplyCategory)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {SUPPLY_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              required
              value={reqQuantity}
              onChange={(e) => setReqQuantity(e.target.value)}
              placeholder="Quantity"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={reqUrgency}
              onChange={(e) => setReqUrgency(e.target.value as UrgencyLevel)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>
            <input
              value={reqNotes}
              onChange={(e) => setReqNotes(e.target.value)}
              placeholder="Operational notes (e.g. cold-wave drop tonight)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-3"
            />
            <div className="flex items-center gap-2 lg:col-span-2">
              <button
                type="submit"
                className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
              >
                Submit Request
              </button>
              <button
                type="button"
                onClick={() => setShowReqForm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
            </div>
          </form>
        </Card>
      )}

      {editingReq && (
        <Card className="border-brand-300 bg-brand-50/40 p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Update Requirement: {editingReq.shelterName} ·{' '}
            {formatCategory(editingReq.category)}
          </h3>
          <form
            onSubmit={handleUpdateRequirement}
            className="mt-3 flex flex-wrap items-center gap-3"
          >
            <input
              type="number"
              min={editingReq.quantityReserved + editingReq.quantityFulfilled}
              required
              value={editQty}
              onChange={(e) => setEditQty(e.target.value)}
              className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <select
              value={editUrgency}
              onChange={(e) => setEditUrgency(e.target.value as UrgencyLevel)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white"
            >
              Save Changes
            </button>
            <button
              type="button"
              onClick={() => setEditingReq(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700"
            >
              Cancel
            </button>
          </form>
        </Card>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        {(
          [
            ['requirements', `Supply Requirements (${requirements.length})`],
            ['shelters', `Registered Shelters (${shelters.length})`],
            ['deliveries', `Incoming & Past Deliveries (${deliveries.length})`],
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
        <Card className="p-6 text-sm text-slate-500">Loading records...</Card>
      ) : tab === 'requirements' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Shelter & Location</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Urgency</th>
                  <th className="px-4 py-3 text-right">Req / Res / Fulfilled</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Submitted</th>
                  {canEdit && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {requirements.map((req) => {
                  const remaining = Math.max(
                    0,
                    req.quantityRequested -
                      req.quantityFulfilled -
                      req.quantityReserved
                  );
                  return (
                    <tr key={req.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {req.shelterName}
                          </span>
                          {req.isSimulated && (
                            <StatusBadge tone="amber">SIMULATED</StatusBadge>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {req.location.city} · {req.notes ?? 'Standard winter need'}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {formatCategory(req.category)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={urgencyBadgeTone(req.urgency)}>
                          {req.urgency}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {req.quantityRequested}
                        </span>{' '}
                        / <span className="text-sky-700">{req.quantityReserved}</span>{' '}
                        / <span className="text-emerald-700">{req.quantityFulfilled}</span>
                        <div className="text-[11px] text-slate-500">
                          {remaining} unallocated
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={statusBadgeTone(req.status)}>
                          {req.status}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateTime(req.createdAt)}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          {req.status !== 'FULFILLED' &&
                            req.status !== 'CANCELLED' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReq(req);
                                  setEditQty(String(req.quantityRequested));
                                  setEditUrgency(req.urgency);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit
                              </button>
                            )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'shelters' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {shelters.map((s) => (
            <Card key={s.id} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900">{s.name}</h3>
                  <p className="text-xs text-slate-500">
                    {s.address} · {s.city}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {s.verified && (
                    <StatusBadge tone="emerald">
                      <ShieldCheck className="mr-1 h-3 w-3" /> Verified
                    </StatusBadge>
                  )}
                  {s.isSimulated && (
                    <StatusBadge tone="amber">SIMULATED</StatusBadge>
                  )}
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs">
                <div>
                  <span className="text-slate-500">Occupancy</span>
                  <p className="font-mono font-semibold text-slate-900">
                    {s.currentOccupancy} / {s.capacity}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Coordinator</span>
                  <p className="font-medium text-slate-900">{s.contactName}</p>
                </div>
                <div>
                  <span className="text-slate-500">Coordinates</span>
                  <p className="font-mono text-slate-700">
                    {s.latitude.toFixed(2)}, {s.longitude.toFixed(2)}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Delivery</th>
                  <th className="px-4 py-3">Destination Shelter</th>
                  <th className="px-4 py-3">Volunteer</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Receipt Confirmation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {deliveries.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-slate-800">
                        {d.id}
                      </p>
                      <p className="text-xs text-slate-500">
                        From {d.centreName}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {d.shelterName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {d.volunteerName ?? 'Unassigned'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {d.quantity} {d.category}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={statusBadgeTone(d.status)}>
                        {d.status}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {d.status === 'DELIVERED' && canEdit ? (
                        <button
                          type="button"
                          onClick={() => handleAcknowledgeDelivery(d.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Confirm Receipt
                        </button>
                      ) : d.status === 'ACKNOWLEDGED' ? (
                        <span className="text-xs font-medium text-emerald-700">
                          Confirmed {formatDateTime(d.acknowledgedAt)}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Awaiting arrival
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </PageFrame>
  );
}
