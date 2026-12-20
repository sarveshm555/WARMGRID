import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Boxes,
  CheckCircle2,
  PackageCheck,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertBanner,
  Card,
  PageFrame,
  StatusBadge,
} from '../components/ui/Primitives';
import { apiRequest } from '../lib/api';
import {
  formatCategory,
  formatDateTime,
  statusBadgeTone,
  urgencyBadgeTone,
} from '../lib/format';
import type {
  AllocationRecommendation,
  AuditEvent,
  OperationalNotification,
  ShortageRiskItem,
} from '../types';

interface DashboardSummary {
  mode: 'local' | 'aws';
  simulatedBanner: boolean;
  kpis: {
    sheltersCount: number;
    centresCount: number;
    volunteersActive: number;
    openRequirementsCount: number;
    criticalRequirementsCount: number;
    availableInventoryUnits: number;
    reservedInventoryUnits: number;
    distributedInventoryUnits: number;
    activeDeliveriesCount: number;
    completedDeliveriesCount: number;
    fulfillmentRatePct: number;
    allocationCoveragePct: number;
  };
  categorySupplyVsDemand: Array<{
    category: string;
    available: number;
    demandRemaining: number;
    netDeficit: number;
    riskLevel: string;
  }>;
  shortageRisks: ShortageRiskItem[];
  topRecommendations: AllocationRecommendation[];
  recentNotifications: OperationalNotification[];
  recentAuditEvents: AuditEvent[];
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<DashboardSummary>('/dashboard/summary')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load dashboard'
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <PageFrame title="Operations Dashboard">
        <Card className="p-8 text-center text-sm text-slate-600">
          Loading winter relief network metrics...
        </Card>
      </PageFrame>
    );
  }

  if (error || !data) {
    return (
      <PageFrame title="Operations Dashboard">
        <AlertBanner
          tone="error"
          message={error ?? 'Unable to load operations summary'}
        />
      </PageFrame>
    );
  }

  const severeShortages = data.shortageRisks.filter(
    (s) => s.riskLevel === 'SEVERE'
  );

  const chartData = data.categorySupplyVsDemand.map((row) => ({
    name: formatCategory(row.category).replace('Thermal ', '').replace('Winter ', ''),
    Available: row.available,
    'Open Demand': row.demandRemaining,
  }));

  return (
    <PageFrame
      title="Operations Command Dashboard"
      subtitle="Live visibility across shelters, collection centres, atomic reservations, and last-mile deliveries."
      actions={
        <>
          <Link
            to="/allocations"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-800"
          >
            Run Allocation Engine
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/ai"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            AI Briefing
          </Link>
        </>
      }
    >
      {data.simulatedBanner && (
        <AlertBanner
          tone="warning"
          title="Simulated Winter-Relief Dataset Active"
          message="Pre-seeded shelters, hubs, volunteers, and cold-wave demands are simulated demonstration records for evaluation. Any new records you add operate on the same transactional engine."
        />
      )}

      {severeShortages.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <p className="text-sm font-semibold text-rose-950">
                Cold-Wave Supply Deficit Detected ({severeShortages.length}{' '}
                categories)
              </p>
              <p className="text-xs text-rose-800">
                {severeShortages
                  .map(
                    (s) =>
                      `${formatCategory(s.category)}: short by ${s.netDeficit} units`
                  )
                  .join(' · ')}
              </p>
            </div>
          </div>
          <Link
            to="/ai"
            className="shrink-0 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
          >
            Inspect Forecast
          </Link>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Open Shelter Requests
            </span>
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {data.kpis.openRequirementsCount}
            </span>
            <span className="text-xs font-medium text-rose-700">
              {data.kpis.criticalRequirementsCount} CRITICAL
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Across {data.kpis.sheltersCount} verified winter shelters
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Available Stock
            </span>
            <Boxes className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {data.kpis.availableInventoryUnits}
            </span>
            <span className="text-xs font-medium text-slate-600">
              units ready
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {data.kpis.reservedInventoryUnits} reserved ·{' '}
            {data.kpis.centresCount} collection hubs
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Active Deliveries
            </span>
            <Truck className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {data.kpis.activeDeliveriesCount}
            </span>
            <span className="text-xs font-medium text-slate-600">
              in pipeline
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {data.kpis.volunteersActive} active volunteers ·{' '}
            {data.kpis.completedDeliveriesCount} acknowledged
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Network Coverage
            </span>
            <PackageCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {data.kpis.allocationCoveragePct}%
            </span>
            <span className="text-xs font-medium text-emerald-700">
              {data.kpis.fulfillmentRatePct}% delivered
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {data.kpis.distributedInventoryUnits} units verified at shelters
          </p>
        </Card>
      </div>

      {/* Chart + Top Recommendations */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Available Stock vs. Remaining Demand
              </h2>
              <p className="text-xs text-slate-500">
                Computed directly from live inventory batches and open shelter
                requests
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="Available"
                  fill="#0262c5"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="Open Demand"
                  fill="#f58f0b"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Operational Alerts (SNS / EventBridge)
            </h2>
            <Bell className="h-4 w-4 text-slate-400" />
          </div>
          <div className="space-y-3">
            {data.recentNotifications.slice(0, 4).map((notif) => (
              <div
                key={notif.id}
                className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge
                    tone={
                      notif.severity === 'CRITICAL'
                        ? 'red'
                        : notif.severity === 'WARNING'
                          ? 'amber'
                          : 'blue'
                    }
                  >
                    {notif.channel} · {notif.severity}
                  </StatusBadge>
                  <span className="text-[11px] text-slate-500">
                    {formatDateTime(notif.createdAt)}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-slate-900">
                  {notif.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">{notif.message}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Top Deterministic Allocation Matches & Audit Feed */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Top Deterministic Allocation Recommendations
              </h2>
              <p className="text-xs text-slate-500">
                Ranked by urgency, Haversine proximity, stock match, and
                volunteer readiness
              </p>
            </div>
            <Link
              to="/allocations"
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              Open Workbench
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Shelter Need</th>
                  <th className="px-4 py-3">Source Hub</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {data.topRecommendations.map((rec) => (
                  <tr key={rec.recommendationId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <StatusBadge tone={statusBadgeTone(rec.priority)}>
                        {rec.priority}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {rec.shelterName}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <span>{formatCategory(rec.category)}</span>
                        <StatusBadge tone={urgencyBadgeTone(rec.urgency)}>
                          {rec.urgency}
                        </StatusBadge>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p className="font-medium">{rec.centreName}</p>
                      <p className="text-slate-500">
                        {rec.breakdown.distanceKm} km · ~
                        {rec.breakdown.estimatedTravelMins}m
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {rec.recommendedQuantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-brand-700">
                      {rec.breakdown.totalScore}
                    </td>
                  </tr>
                ))}
                {data.topRecommendations.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-6 text-center text-xs text-slate-500"
                    >
                      No pending matches currently require allocation.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Audit Trail
            </h2>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="space-y-3">
            {data.recentAuditEvents.slice(0, 6).map((evt) => (
              <div
                key={evt.id}
                className="border-l-2 border-brand-500/50 pl-3 text-xs"
              >
                <p className="font-medium text-slate-900">{evt.summary}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {evt.action} · {formatDateTime(evt.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </PageFrame>
  );
}
