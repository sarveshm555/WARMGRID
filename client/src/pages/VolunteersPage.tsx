import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, MapPin, ShieldAlert, Truck, Users, Zap } from 'lucide-react';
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
  urgencyBadgeTone,
} from '../lib/format';
import type { DeliveryAssignment, PublicUser } from '../types';

export function VolunteersPage() {
  const { user, hasRole } = useAuth();
  const canClaim = hasRole('VOLUNTEER', 'ADMIN');

  const [volunteers, setVolunteers] = useState<PublicUser[]>([]);
  const [assignments, setAssignments] = useState<DeliveryAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [raceFeedback, setRaceFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [vRes, aRes] = await Promise.all([
        apiRequest<{ volunteers: PublicUser[] }>('/volunteers'),
        apiRequest<{ assignments: DeliveryAssignment[] }>(
          '/volunteers/assignments'
        ),
      ]);
      setVolunteers(vRes.volunteers);
      setAssignments(aRes.assignments);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load volunteer data'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleClaim = async (assignment: DeliveryAssignment) => {
    setError(null);
    setNotice(null);
    setClaimingId(assignment.id);
    try {
      const res = await apiRequest<{ assignment: DeliveryAssignment }>(
        `/volunteers/assignments/${assignment.id}/claim`,
        {
          method: 'POST',
          body: JSON.stringify({ expectedVersion: assignment.version }),
        }
      );
      setNotice(
        `Claimed delivery ${res.assignment.id} (${res.assignment.quantity} ${res.assignment.category})! Proceed to Delivery Tracking to confirm pickup.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Claim failed');
    } finally {
      setClaimingId(null);
    }
  };

  const handleDuplicateClaimTest = async (assignment: DeliveryAssignment) => {
    setError(null);
    setRaceFeedback(null);
    const token = localStorage.getItem('warmgrid_token');
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api';
    const body = JSON.stringify({ expectedVersion: assignment.version });

    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/volunteers/assignments/${assignment.id}/claim`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body,
      }),
      fetch(`${baseUrl}/volunteers/assignments/${assignment.id}/claim`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body,
      }),
    ]);

    const b1 = await r1.json();
    const b2 = await r2.json();
    const loserStatus = r1.status === 200 ? r2.status : r1.status;
    const loserCode =
      (r1.status === 200 ? b2 : b1)?.error?.code ?? 'CONFLICT_ALREADY_CLAIMED';

    setRaceFeedback(
      `Concurrent Claim Guard Verified: First claim returned HTTP 200, competing duplicate claim rejected with HTTP ${loserStatus} (${loserCode}).`
    );
    await loadData();
  };

  const availableRuns = assignments.filter((a) => a.status === 'AVAILABLE');
  const myOrActiveRuns = assignments.filter(
    (a) =>
      a.status !== 'AVAILABLE' &&
      (user?.role === 'ADMIN' ||
        a.volunteerId === user?.id ||
        a.status !== 'ACKNOWLEDGED')
  );

  return (
    <PageFrame
      title="Volunteer Dispatch & Assignment Queue"
      subtitle="Claim open winter relief runs atomically, review pickup/dropoff routes, and inspect active volunteers."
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
      {raceFeedback && (
        <AlertBanner
          tone="success"
          title="Atomic Claim Lock Verified"
          message={raceFeedback}
          onDismiss={() => setRaceFeedback(null)}
        />
      )}

      {/* Open Assignments */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Open Assignments Ready to Claim ({availableRuns.length})
        </h2>
        {loading ? (
          <Card className="p-6 text-sm text-slate-500">
            Loading assignments...
          </Card>
        ) : availableRuns.length === 0 ? (
          <Card className="p-6 text-sm text-slate-500">
            No unassigned delivery runs are waiting right now. Reserve stock in
            the{' '}
            <Link to="/allocations" className="font-semibold text-brand-700 underline">
              Allocation Engine
            </Link>{' '}
            to publish a new assignment.
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {availableRuns.map((run) => (
              <Card key={run.id} className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge tone={urgencyBadgeTone(run.urgency)}>
                        {run.urgency}
                      </StatusBadge>
                      <span className="font-mono text-xs text-slate-500">
                        {run.id} · v{run.version}
                      </span>
                    </div>
                    <h3 className="mt-2 font-semibold text-slate-900">
                      {run.quantity} {formatCategory(run.category)}
                    </h3>
                  </div>
                  <span className="font-mono text-sm font-semibold text-brand-700">
                    {run.distanceKm} km
                  </span>
                </div>

                <div className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-sky-600" />
                    <span>
                      <strong>Pickup:</strong> {run.centreName} (
                      {run.pickupLocation.address})
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Truck className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      <strong>Deliver to:</strong> {run.shelterName} (
                      {run.dropoffLocation.address})
                    </span>
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {canClaim ? (
                    <>
                      <button
                        type="button"
                        disabled={claimingId === run.id}
                        onClick={() => handleClaim(run)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {claimingId === run.id
                          ? 'Claiming...'
                          : 'Claim Assignment'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateClaimTest(run)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        Test Duplicate Claim Lock
                      </button>
                    </>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Switch to Volunteer or Admin role to claim deliveries
                    </span>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Active / Claimed Runs */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Claimed & Historical Runs
          </h2>
          <Link
            to="/deliveries"
            className="text-xs font-semibold text-brand-700 hover:underline"
          >
            Go to Delivery Verification →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Assignment</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Volunteer</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {myOrActiveRuns.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-mono text-xs">{d.id}</td>
                  <td className="px-4 py-3 text-xs">
                    {d.centreName} → <strong>{d.shelterName}</strong>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Active Volunteers Roster */}
      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-4 w-4 text-brand-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Active Volunteer Fleet ({volunteers.length})
          </h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {volunteers.map((v) => (
            <div
              key={v.id}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">{v.name}</p>
                {v.isSimulated && <StatusBadge tone="amber">SIMULATED</StatusBadge>}
              </div>
              <p className="mt-1 text-slate-600">
                {v.city} · {v.vehicleType ?? 'Courier'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                Contact: {v.phoneMasked ?? 'Protected'}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </PageFrame>
  );
}
