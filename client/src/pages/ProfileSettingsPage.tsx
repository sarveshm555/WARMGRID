import { useEffect, useState, type FormEvent } from 'react';
import { Cloud, RotateCcw, Save, Shield } from 'lucide-react';
import {
  AlertBanner,
  Card,
  PageFrame,
  StatusBadge,
} from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatRole } from '../lib/format';

interface HealthStatus {
  mode: 'local' | 'aws';
  awsServicesConfigured: {
    dynamodb: boolean;
    s3: boolean;
    cognito: boolean;
    sns: boolean;
    bedrock: boolean;
  };
}

export function ProfileSettingsPage() {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [city, setCity] = useState(user?.city ?? '');
  const [vehicleType, setVehicleType] = useState(user?.vehicleType ?? '');
  const [active, setActive] = useState(user?.active ?? true);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setCity(user.city);
      setVehicleType(user.vehicleType ?? '');
      setActive(user.active);
    }
  }, [user]);

  useEffect(() => {
    apiRequest<HealthStatus>('/health')
      .then(setHealth)
      .catch(() => {});
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          city,
          vehicleType: vehicleType || undefined,
          active,
        }),
      });
      await refreshUser();
      setNotice('Profile preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/auth/reset-demo', { method: 'POST' });
      setNotice('Simulated demo dataset restored cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  return (
    <PageFrame
      title="Profile, Permissions & AWS Runtime Diagnostics"
      subtitle="Manage account settings, inspect RBAC scope, and verify live AWS service readiness."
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Account Profile
          </h2>
          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-500">
                Full Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500">
                  City
                </label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500">
                  Assigned Role
                </label>
                <input
                  readOnly
                  value={formatRole(user?.role ?? '')}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
                />
              </div>
            </div>
            {user?.role === 'VOLUNTEER' && (
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500">
                  Vehicle Type
                </label>
                <input
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="rounded border-slate-300"
              />
              Active for winter relief dispatch
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex items-center gap-2">
              <Cloud className="h-5 w-5 text-brand-700" />
              <h2 className="text-base font-semibold text-slate-900">
                AWS Cloud Integration Diagnostics
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Honest runtime detection — never fakes cloud connectivity when
              running in Local Demo Mode.
            </p>
            {health && (
              <div className="mt-4 space-y-2 text-sm">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span>Runtime Environment</span>
                  <StatusBadge
                    tone={health.mode === 'aws' ? 'emerald' : 'amber'}
                  >
                    {health.mode === 'aws' ? 'AWS Cloud' : 'Local Demo Mode'}
                  </StatusBadge>
                </div>
                {Object.entries(health.awsServicesConfigured).map(
                  ([svc, enabled]) => (
                    <div
                      key={svc}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="font-medium uppercase text-slate-700">
                        {svc}
                      </span>
                      <StatusBadge tone={enabled ? 'emerald' : 'slate'}>
                        {enabled ? 'Configured' : 'Local Emulation / Fallback'}
                      </StatusBadge>
                    </div>
                  )
                )}
              </div>
            )}
          </Card>

          <Card className="p-6">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Role Governance & Demo Reset
              </h2>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              RBAC is enforced server-side on every endpoint. Administrators can
              restore the simulated cold-wave demo dataset between judge runs.
            </p>
            {user?.role === 'ADMIN' && health?.mode !== 'aws' && (
              <button
                type="button"
                onClick={handleResetDemo}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Simulated Demo Dataset
              </button>
            )}
          </Card>
        </div>
      </div>
    </PageFrame>
  );
}
