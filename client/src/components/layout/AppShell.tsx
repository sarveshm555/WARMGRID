import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Boxes,
  Building2,
  Cpu,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Settings,
  Snowflake,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatRole } from '../../lib/format';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/shelters', label: 'Shelter Needs', icon: Building2 },
  { to: '/inventory', label: 'Donation Stock', icon: Boxes },
  { to: '/allocations', label: 'Allocation Engine', icon: Scale },
  { to: '/volunteers', label: 'Volunteers', icon: Users },
  { to: '/deliveries', label: 'Delivery Tracking', icon: Truck },
  { to: '/ai', label: 'AI Intelligence', icon: Cpu },
  { to: '/reports', label: 'Reports & Audit', icon: BarChart3 },
  { to: '/settings', label: 'Profile & AWS', icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, runtimeMode, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/auth');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-brand-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <NavLink to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/20 text-brand-300 ring-1 ring-brand-400/30">
            <Snowflake className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-base font-bold tracking-wider text-white">
              WARMGRID
            </span>
            <span className="block text-[11px] text-brand-200/80">
              Winter Relief Network
            </span>
          </div>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-slate-400 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-brand-600/30 text-white ring-1 ring-brand-400/30'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0 text-brand-300" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {user && (
        <div className="border-t border-white/10 p-4">
          <div className="rounded-lg bg-white/5 p-3">
            <p className="truncate text-sm font-semibold text-white">
              {user.name}
            </p>
            <p className="mt-0.5 text-xs text-brand-200">
              {formatRole(user.role)}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-400">
              {user.city}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  runtimeMode === 'aws'
                    ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600/20'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/25'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                {runtimeMode === 'aws'
                  ? 'AWS SERVERLESS MODE'
                  : 'LOCAL DEMO MODE · SIMULATED DATA'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <span className="hidden sm:inline">
              Every blanket should reach someone who needs it.
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
