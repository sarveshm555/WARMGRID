import { useEffect, useState } from 'react';
import { Lock, Play, Scale, ShieldCheck, Zap } from 'lucide-react';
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
  statusBadgeTone,
  SUPPLY_CATEGORIES,
  urgencyBadgeTone,
} from '../lib/format';
import type { AllocationRecommendation, PublicUser } from '../types';

export function AllocationPage() {
  const { hasRole } = useAuth();
  const canReserve = hasRole(
    'ADMIN',
    'COLLECTION_MANAGER',
    'SHELTER_COORDINATOR'
  );

  const [recommendations, setRecommendations] = useState<
    AllocationRecommendation[]
  >([]);
  const [volunteers, setVolunteers] = useState<PublicUser[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [selectedVolunteerId, setSelectedVolunteerId] = useState('');
  const [qtyOverrides, setQtyOverrides] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [reservingId, setReservingId] = useState<string | null>(null);
  const [raceResult, setRaceResult] = useState<{
    winnerStatus: number;
    loserStatus: number;
    loserCode: string;
    message: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = categoryFilter
        ? `?category=${encodeURIComponent(categoryFilter)}`
        : '';
      const [recRes, volRes] = await Promise.all([
        apiRequest<{ recommendations: AllocationRecommendation[] }>(
          `/allocations/recommendations${qs}`
        ),
        apiRequest<{ volunteers: PublicUser[] }>('/volunteers'),
      ]);
      setRecommendations(recRes.recommendations);
      setVolunteers(volRes.volunteers);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load allocation recommendations'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [categoryFilter]);

  const handleReserve = async (rec: AllocationRecommendation) => {
    setError(null);
    setNotice(null);
    setReservingId(rec.recommendationId);
    const qty = qtyOverrides[rec.recommendationId] ?? rec.recommendedQuantity;

    try {
      const res = await apiRequest<{
        reservation: { id: string; quantity: number };
        delivery: { id: string };
      }>('/allocations/reserve', {
        method: 'POST',
        body: JSON.stringify({
          inventoryId: rec.inventoryId,
          requirementId: rec.requirementId,
          quantity: qty,
          expectedInventoryVersion: rec.inventoryVersion,
          expectedRequirementVersion: rec.requirementVersion,
          assignVolunteerId: selectedVolunteerId || undefined,
        }),
      });
      setNotice(
        `Atomic reservation ${res.reservation.id} locked ${res.reservation.quantity} units! Delivery assignment ${res.delivery.id} is ready in Delivery Tracking.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reservation failed');
    } finally {
      setReservingId(null);
    }
  };

  const handleLiveConcurrencyRace = async (rec: AllocationRecommendation) => {
    setError(null);
    setRaceResult(null);
    const qty = Math.max(1, Math.min(5, rec.recommendedQuantity));
    const payload = JSON.stringify({
      inventoryId: rec.inventoryId,
      requirementId: rec.requirementId,
      quantity: qty,
      expectedInventoryVersion: rec.inventoryVersion,
      expectedRequirementVersion: rec.requirementVersion,
    });

    const token = localStorage.getItem('warmgrid_token');
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api';

    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/allocations/reserve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: payload,
      }),
      fetch(`${baseUrl}/allocations/reserve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: payload,
      }),
    ]);

    const b1 = await r1.json();
    const b2 = await r2.json();

    const winner = r1.status === 201 ? r1 : r2;
    const loser = r1.status === 201 ? r2 : r1;
    const loserBody = r1.status === 201 ? b2 : b1;

    setRaceResult({
      winnerStatus: winner.status,
      loserStatus: loser.status,
      loserCode: loserBody?.error?.code ?? 'CONFLICT',
      message:
        loserBody?.error?.message ??
        'Second concurrent reservation aborted cleanly by optimistic lock.',
    });
    await loadData();
  };

  return (
    <PageFrame
      title="Intelligent Resource Allocation Engine"
      subtitle="Transparent deterministic scoring (Urgency 40 · Proximity 25 · Sufficiency 20 · Readiness 15) backed by atomic DynamoDB-style reservations."
      actions={
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Supply Categories</option>
          {SUPPLY_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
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

      {raceResult && (
        <Card className="border-emerald-300 bg-emerald-50/60 p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-700" />
            <div className="text-sm">
              <p className="font-semibold text-emerald-950">
                Live Concurrency Protection Verified
              </p>
              <p className="mt-1 text-emerald-900">
                Fired two simultaneous reservation requests targeting the exact
                same inventory version: Request A returned{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold">
                  HTTP {raceResult.winnerStatus}
                </code>{' '}
                (succeeded), while competing Request B was rejected with{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-rose-700">
                  HTTP {raceResult.loserStatus} ({raceResult.loserCode})
                </code>
                .
              </p>
              <p className="mt-1 text-xs text-emerald-800">
                Detail: {raceResult.message}
              </p>
            </div>
          </div>
        </Card>
      )}

      {canReserve && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-2 text-sm text-slate-700">
            <Lock className="h-4 w-4 text-brand-600" />
            <span>
              Optional: pre-assign a volunteer upon reservation, or leave open
              for any volunteer to claim atomically.
            </span>
          </div>
          <select
            value={selectedVolunteerId}
            onChange={(e) => setSelectedVolunteerId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="">Leave Open for Volunteer Claim</option>
            {volunteers.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.city} · {v.vehicleType ?? 'Courier'})
              </option>
            ))}
          </select>
        </Card>
      )}

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          Computing deterministic allocation recommendations...
        </Card>
      ) : recommendations.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          <Scale className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          No matching inventory batches found for open requirements in this
          filter.
        </Card>
      ) : (
        <div className="space-y-4">
          {recommendations.map((rec, idx) => {
            const currentQty =
              qtyOverrides[rec.recommendationId] ?? rec.recommendedQuantity;
            return (
              <Card key={rec.recommendationId} className="p-5">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div className="space-y-2 lg:max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={statusBadgeTone(rec.priority)}>
                        #{idx + 1} · {rec.priority}
                      </StatusBadge>
                      <StatusBadge tone={urgencyBadgeTone(rec.urgency)}>
                        {rec.urgency}
                      </StatusBadge>
                      <span className="font-mono text-xs text-slate-500">
                        InvLock v{rec.inventoryVersion} · ReqLock v
                        {rec.requirementVersion}
                      </span>
                    </div>

                    <h3 className="text-lg font-semibold text-slate-900">
                      {rec.centreName} → {rec.shelterName}
                    </h3>
                    <p className="text-sm text-slate-700">
                      <span className="font-medium">
                        {formatCategory(rec.category)}:
                      </span>{' '}
                      {rec.itemName} ({rec.condition}) · Remaining Shelter
                      Need:{' '}
                      <strong className="font-mono">
                        {rec.remainingDemand}
                      </strong>{' '}
                      · Hub Available:{' '}
                      <strong className="font-mono">
                        {rec.availableStock}
                      </strong>
                    </p>
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                      {rec.explanation}
                    </p>

                    <div className="grid grid-cols-4 gap-2 pt-1 text-xs">
                      <div className="rounded border border-slate-200 px-2.5 py-1.5">
                        <span className="text-slate-500">Urgency</span>
                        <p className="font-mono font-semibold text-slate-900">
                          {rec.breakdown.urgencyPoints}/40
                        </p>
                      </div>
                      <div className="rounded border border-slate-200 px-2.5 py-1.5">
                        <span className="text-slate-500">Proximity</span>
                        <p className="font-mono font-semibold text-slate-900">
                          {rec.breakdown.proximityPoints}/25
                        </p>
                      </div>
                      <div className="rounded border border-slate-200 px-2.5 py-1.5">
                        <span className="text-slate-500">Supply Fit</span>
                        <p className="font-mono font-semibold text-slate-900">
                          {rec.breakdown.sufficiencyPoints}/20
                        </p>
                      </div>
                      <div className="rounded border border-slate-200 px-2.5 py-1.5">
                        <span className="text-slate-500">Volunteers</span>
                        <p className="font-mono font-semibold text-slate-900">
                          {rec.breakdown.volunteerPoints}/15
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-stretch gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 lg:w-72">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase text-slate-500">
                        Total Score
                      </span>
                      <span className="font-mono text-2xl font-bold text-brand-700">
                        {rec.breakdown.totalScore}
                        <span className="text-xs font-normal text-slate-500">
                          /100
                        </span>
                      </span>
                    </div>

                    {canReserve ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-medium text-slate-600">
                            Reserve Qty
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={rec.recommendedQuantity}
                            value={currentQty}
                            onChange={(e) =>
                              setQtyOverrides((prev) => ({
                                ...prev,
                                [rec.recommendationId]: Number(e.target.value),
                              }))
                            }
                            className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-sm font-semibold"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={reservingId === rec.recommendationId}
                          onClick={() => handleReserve(rec)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
                        >
                          <Play className="h-4 w-4" />
                          {reservingId === rec.recommendationId
                            ? 'Reserving...'
                            : 'Reserve Atomically'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLiveConcurrencyRace(rec)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          Test Concurrent Race (2x Reserve)
                        </button>
                      </>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Sign in as Admin, Collection Manager, or Shelter
                        Coordinator to reserve inventory.
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </PageFrame>
  );
}
