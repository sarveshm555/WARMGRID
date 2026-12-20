import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Radar,
  Send,
  ShieldCheck,
} from 'lucide-react';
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
} from '../lib/format';
import type { AiInsightResponse } from '../types';

const CAPABILITIES = [
  { id: 'OPERATIONAL_BRIEFING', label: 'Operational Briefing' },
  { id: 'SHELTER_SUMMARY', label: 'Shelter Summary' },
  { id: 'DEMAND_TRENDS', label: 'Demand Trends' },
  { id: 'ALLOCATION_EXPLANATION', label: 'Allocation Explainer' },
  { id: 'SHORTAGE_FORECAST', label: 'Shortage Forecast' },
] as const;

export function AiIntelligencePage() {
  const { hasRole } = useAuth();
  const canScan = hasRole(
    'ADMIN',
    'COLLECTION_MANAGER',
    'SHELTER_COORDINATOR'
  );

  const [capability, setCapability] = useState<string>('OPERATIONAL_BRIEFING');
  const [question, setQuestion] = useState('');
  const [insight, setInsight] = useState<AiInsightResponse | null>(null);
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInsight = async (cap: string, customQ?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AiInsightResponse>('/ai/insights', {
        method: 'POST',
        body: JSON.stringify({
          capability: cap,
          question: customQ || undefined,
        }),
      });
      setInsight(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate AI insight'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInsight('OPERATIONAL_BRIEFING');
  }, []);

  const handleQuestionSubmit = (e: FormEvent) => {
    e.preventDefault();
    fetchInsight(capability, question);
  };

  const handleShortageScan = async () => {
    setError(null);
    try {
      const res = await apiRequest<{
        scannedAt: string;
        severeDeficits: Array<{ category: string; netDeficit: number }>;
        alertCreated: boolean;
      }>('/ai/shortage-scan', { method: 'POST' });
      setScanResult(
        res.alertCreated
          ? `EventBridge Shortage Scan complete (${formatDateTime(res.scannedAt)}): Alert dispatched for ${res.severeDeficits.map((d) => `${formatCategory(d.category)} (-${d.netDeficit})`).join(', ')}.`
          : `EventBridge Shortage Scan complete (${formatDateTime(res.scannedAt)}): Zero severe regional deficits detected.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to run shortage scan'
      );
    }
  };

  return (
    <PageFrame
      title="AI Winter Relief Intelligence Centre"
      subtitle="Database-grounded operational briefings, demand trend synthesis, and shortage risk analysis powered by Amazon Bedrock with deterministic fallback."
      actions={
        canScan && (
          <button
            type="button"
            onClick={handleShortageScan}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ember-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-ember-700"
          >
            <Radar className="h-4 w-4" />
            Run EventBridge Shortage Scan
          </button>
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
      {scanResult && (
        <AlertBanner
          tone="warning"
          title="Scheduled Shortage Check Triggered"
          message={scanResult}
          onDismiss={() => setScanResult(null)}
        />
      )}

      {/* Capability Selector */}
      <div className="flex flex-wrap gap-2">
        {CAPABILITIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setCapability(c.id);
              fetchInsight(c.id, question);
            }}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              capability === c.id
                ? 'bg-brand-700 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Custom Grounded Prompt */}
      <Card className="p-4">
        <form onSubmit={handleQuestionSubmit} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a grounded operational question (e.g., Which cold-wave hub should prioritize blankets tonight?)"
            className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Analyze Live State
          </button>
        </form>
      </Card>

      {loading || !insight ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          Synthesizing grounded operational intelligence...
        </Card>
      ) : (
        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <Cpu className="h-5 w-5 text-brand-700" />
                <StatusBadge
                  tone={
                    insight.engineMode === 'amazon-bedrock' ? 'emerald' : 'blue'
                  }
                >
                  {insight.engineMode === 'amazon-bedrock'
                    ? 'Amazon Bedrock Converse Live'
                    : 'Deterministic Grounded Fallback'}
                </StatusBadge>
                <span className="font-mono text-xs text-slate-500">
                  {insight.modelId}
                </span>
              </div>
              <span className="text-xs text-slate-500">
                Generated {formatDateTime(insight.generatedAt)}
              </span>
            </div>

            {insight.fallbackReason && (
              <p className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                <strong>Mode Note:</strong> {insight.fallbackReason}
              </p>
            )}

            <h2 className="mt-4 text-xl font-bold text-slate-900">
              {insight.headline}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              {insight.executiveSummary}
            </p>

            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Activity className="h-4 w-4 text-brand-600" />
                  Key Grounded Findings
                </h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
                  {insight.keyFindings.map((item, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="font-mono font-bold text-brand-700">
                        0{i + 1}
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-emerald-50/40 p-4">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Recommended Operational Actions
                </h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
                  {insight.recommendedActions.map((item, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="font-mono font-bold text-emerald-700">
                        →
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          {/* Grounded Shortage Risk Table */}
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Category Supply Deficit Forecast (Live DB Snapshot)
                </h3>
              </div>
              <span className="text-xs text-slate-500">
                Strict read-only grounding — AI cannot invent stock
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Available Stock</th>
                    <th className="px-4 py-3 text-right">Remaining Demand</th>
                    <th className="px-4 py-3 text-right">Net Deficit</th>
                    <th className="px-4 py-3">Risk Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {insight.shortageRisks.map((risk) => (
                    <tr key={risk.category}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {formatCategory(risk.category)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {risk.totalAvailableStock}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {risk.totalRemainingDemand}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-rose-700">
                        {risk.netDeficit > 0 ? `-${risk.netDeficit}` : '0'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={statusBadgeTone(risk.riskLevel)}>
                          {risk.riskLevel}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </PageFrame>
  );
}
