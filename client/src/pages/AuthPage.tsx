import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { Cloud, ShieldAlert, Snowflake, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AlertBanner, Card } from '../components/ui/Primitives';
import type { UserRole } from '../types';

const DEMO_ACCOUNTS = [
  {
    label: 'Admin (Ops Director)',
    email: 'admin@warmgrid.org',
    pass: 'Admin@2026',
    role: 'ADMIN',
  },
  {
    label: 'Shelter Coordinator',
    email: 'shelter@warmgrid.org',
    pass: 'Shelter@2026',
    role: 'SHELTER_COORDINATOR',
  },
  {
    label: 'Collection Manager',
    email: 'centre@warmgrid.org',
    pass: 'Centre@2026',
    role: 'COLLECTION_MANAGER',
  },
  {
    label: 'Volunteer Courier',
    email: 'volunteer@warmgrid.org',
    pass: 'Volunteer@2026',
    role: 'VOLUNTEER',
  },
];

export function AuthPage() {
  const { login, register, runtimeMode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo =
    (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('New Delhi');
  const [role, setRole] = useState<Exclude<UserRole, 'ADMIN'>>('VOLUNTEER');
  const [vehicleType, setVehicleType] = useState('Utility Van');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(email, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await register({
        name,
        email,
        password,
        role,
        city,
        phone: phone || undefined,
        vehicleType: role === 'VOLUNTEER' ? vehicleType : undefined,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string, demoPass: string) => {
    setSubmitting(true);
    setError(null);
    try {
      await login(demoEmail, demoPass);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-950 text-brand-300">
              <Snowflake className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-wider text-brand-950">
              WARMGRID
            </span>
          </Link>
          <Link
            to="/"
            className="text-sm font-medium text-brand-700 hover:underline"
          >
            Back to overview
          </Link>
        </div>

        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="p-6 lg:col-span-3">
            <div className="mb-6 flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                }}
                className={`flex-1 rounded-md py-2 text-sm font-semibold transition ${
                  tab === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError(null);
                }}
                className={`flex-1 rounded-md py-2 text-sm font-semibold transition ${
                  tab === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register Account
              </button>
            </div>

            {error && (
              <div className="mb-4">
                <AlertBanner
                  tone="error"
                  message={error}
                  onDismiss={() => setError(null)}
                />
              </div>
            )}

            {tab === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="coordinator@warmgrid.org"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-brand-700 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-800 disabled:opacity-50"
                >
                  {submitting ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Neha Sharma"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Operational Role
                    </label>
                    <select
                      value={role}
                      onChange={(e) =>
                        setRole(
                          e.target.value as Exclude<UserRole, 'ADMIN'>
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="VOLUNTEER">Volunteer Courier</option>
                      <option value="SHELTER_COORDINATOR">
                        Shelter Coordinator
                      </option>
                      <option value="COLLECTION_MANAGER">
                        Collection Centre Manager
                      </option>
                    </select>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@organization.org"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="8+ chars, Aa1! required"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Include uppercase, lowercase, a number, and a symbol.
                    </p>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      City
                    </label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {role === 'VOLUNTEER' ? 'Vehicle Type' : 'Phone (Optional)'}
                    </label>
                    {role === 'VOLUNTEER' ? (
                      <input
                        type="text"
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    ) : (
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91-98..."
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    )}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-brand-700 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-800 disabled:opacity-50"
                >
                  {submitting ? 'Creating account...' : 'Create Account'}
                </button>
              </form>
            )}
          </Card>

          {runtimeMode === 'aws' ? (
            <Card className="bg-slate-900 p-6 text-slate-100 lg:col-span-2">
              <div className="flex items-center gap-2 text-emerald-300">
                <Cloud className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  AWS Cognito Production Mode
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                This deployment authenticates directly against{' '}
                <strong>Amazon Cognito</strong> and stores data in{' '}
                <strong>Amazon DynamoDB</strong>. Local simulated demo accounts
                are disabled in cloud mode.
              </p>
              <div className="mt-4 space-y-2.5 rounded-lg border border-white/10 bg-white/5 p-3.5 text-xs text-slate-200">
                <p className="font-semibold text-white">Getting Started:</p>
                <p>
                  1. Switch to <strong>Register Account</strong> to create a
                  Volunteer, Shelter Coordinator, or Collection Manager profile.
                </p>
                <p>
                  2. Use a strong password with uppercase, lowercase, a number,
                  and a special symbol (e.g. <code>WarmGrid@2026</code>).
                </p>
                <p>
                  3. Sign in anytime using your registered Cognito credentials.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError(null);
                }}
                className="mt-4 w-full rounded-lg bg-brand-600 py-2 text-xs font-semibold text-white transition hover:bg-brand-500"
              >
                Create Production Account
              </button>
            </Card>
          ) : (
            <Card className="bg-slate-900 p-6 text-slate-100 lg:col-span-2">
              <div className="flex items-center gap-2 text-amber-300">
                <ShieldAlert className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Simulated Demo Access
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Explore role-based permissions immediately with seeded simulated
                accounts. No AWS credentials required in Local Demo Mode.
              </p>
              <div className="mt-4 space-y-2.5">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={submitting}
                    onClick={() => quickDemoLogin(acct.email, acct.pass)}
                    className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-left transition hover:bg-white/10 disabled:opacity-50"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {acct.label}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {acct.email}
                      </p>
                    </div>
                    <UserCheck className="h-4 w-4 text-brand-300" />
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
