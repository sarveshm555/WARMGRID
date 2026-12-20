import { useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';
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
import { formatDateTime } from '../lib/format';
import type { AuditEvent } from '../types';

interface ReportsOverview {
  generatedAt: string;
  urgencyCounts: Array<{
    urgency: string;
    requests: number;
    unitsRequested: number;
    unitsRemaining: number;
  }>;
  shelterFulfillment: Array<{
    shelterId: string;
    shelterName: string;
    city: string;
    requested: number;
    reserved: number;
    fulfilled: number;
    remaining: number;
    fulfillmentPct: number;
  }>;
  centreUtilization: Array<{
    centreId: string;
    centreName: string;
    city: string;
    available: number;
    reserved: number;
    distributed: number;
    total: number;
  }>;
  totals: {
    reservationsCount: number;
    deliveriesCount: number;
    acknowledgedDeliveries: number;
  };
}

export function ReportsPage() {
  const [report, setReport] = useState<ReportsOverview | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<ReportsOverview>('/reports/overview'),
      apiRequest<{ auditEvents: AuditEvent[] }>('/audit?limit=80'),
    ])
      .then(([r, a]) => {
        setReport(r);
        setAuditEvents(a.auditEvents);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load reports')
      )
      .finally(() => setLoading(false));
  }, []);

  const exportJson = () => {
    if (!report) return;
    const blob = new Blob(
      [JSON.stringify({ report, auditEvents }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `warmgrid-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    if (!report) return;
    const header =
      'Shelter,City,Requested,Reserved,Fulfilled,Remaining,FulfillmentPct\n';
    const rows = report.shelterFulfillment
      .map(
        (s) =>
          `"${s.shelterName}","${s.city}",${s.requested},${s.reserved},${s.fulfilled},${s.remaining},${s.fulfillmentPct}%`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `warmgrid-shelter-fulfillment.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageFrame
      title="Reports, Analytics & Audit History"
      subtitle="Verified shelter fulfillment metrics, collection hub stock utilization, and immutable operational audit trail."
      actions={
        report && (
          <>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              <FileText className="h-4 w-4" />
              Export JSON
            </button>
          </>
        )
      }
    >
      {error && <AlertBanner tone="error" message={error} />}

      {loading || !report ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          Compiling live analytics...
        </Card>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-base font-semibold text-slate-900">
                Shelter Fulfillment Breakdown
              </h2>
              <p className="mb-4 text-xs text-slate-500">
                Fulfilled vs. reserved vs. remaining unallocated demand per
                shelter
              </p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={report.shelterFulfillment.map((s) => ({
                      name: s.shelterName.split(' ').slice(0, 2).join(' '),
                      Fulfilled: s.fulfilled,
                      Reserved: s.reserved,
                      Remaining: s.remaining,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Fulfilled" stackId="a" fill="#059669" />
                    <Bar dataKey="Reserved" stackId="a" fill="#0284c7" />
                    <Bar dataKey="Remaining" stackId="a" fill="#f59e0b" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-semibold text-slate-900">
                Collection Centre Inventory Utilization
              </h2>
              <p className="mb-4 text-xs text-slate-500">
                Available stock vs. active reservations vs. distributed units
              </p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={report.centreUtilization.map((c) => ({
                      name: c.centreName.split(' ').slice(0, 2).join(' '),
                      Available: c.available,
                      Reserved: c.reserved,
                      Distributed: c.distributed,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Available" fill="#0c7ee8" />
                    <Bar dataKey="Reserved" fill="#f59e0b" />
                    <Bar dataKey="Distributed" fill="#059669" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Immutable Operational Audit History ({auditEvents.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {auditEvents.map((evt) => (
                    <tr key={evt.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {formatDateTime(evt.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone="blue">{evt.action}</StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">
                        {evt.actorRole}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-800">
                        {evt.summary}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </PageFrame>
  );
}
