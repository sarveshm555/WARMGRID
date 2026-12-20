import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

describe('WARMGRID Frontend Application', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('renders the landing page with core value proposition and navigation CTA', () => {
    window.history.pushState({}, '', '/');
    render(<App />);
    expect(
      screen.getByText(/Every blanket should reach someone who needs it\./i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Launch Platform/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Deterministic Resource Allocation/i)
    ).toBeInTheDocument();
  });

  it('renders login/registration and clearly labeled simulated demo access on /auth', async () => {
    window.history.pushState({}, '', '/auth');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: { message: 'Unauthorized' } }),
      })
    );
    render(<App />);
    expect(screen.getByText(/Simulated Demo Access/i)).toBeInTheDocument();
    expect(screen.getByText(/Admin \(Ops Director\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Shelter Coordinator/i)).toBeInTheDocument();
    expect(screen.getByText(/Collection Manager/i)).toBeInTheDocument();
    expect(screen.getByText(/Volunteer Courier/i)).toBeInTheDocument();
  });

  it('redirects unauthenticated visitors away from /dashboard to /auth', async () => {
    window.history.pushState({}, '', '/dashboard');
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Simulated Demo Access/i)).toBeInTheDocument();
    });
  });

  it('displays simulated data banner and KPIs when authenticated on /dashboard', async () => {
    localStorage.setItem('warmgrid_token', 'test-jwt-token');
    window.history.pushState({}, '', '/dashboard');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              mode: 'local',
              user: {
                id: 'usr-admin-01',
                name: 'Meera Kapoor (Demo Admin)',
                email: 'admin@warmgrid.org',
                role: 'ADMIN',
                city: 'New Delhi',
                active: true,
                isSimulated: true,
                createdAt: '2026-12-19T00:00:00Z',
              },
            }),
          };
        }
        if (url.includes('/dashboard/summary')) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              mode: 'local',
              simulatedBanner: true,
              kpis: {
                sheltersCount: 4,
                centresCount: 3,
                volunteersActive: 3,
                openRequirementsCount: 6,
                criticalRequirementsCount: 3,
                availableInventoryUnits: 364,
                reservedInventoryUnits: 25,
                distributedInventoryUnits: 20,
                activeDeliveriesCount: 1,
                completedDeliveriesCount: 1,
                fulfillmentRatePct: 7,
                allocationCoveragePct: 16,
              },
              categorySupplyVsDemand: [
                {
                  category: 'BLANKETS',
                  available: 105,
                  demandRemaining: 35,
                  netDeficit: 0,
                  riskLevel: 'ADEQUATE',
                },
              ],
              shortageRisks: [
                {
                  category: 'SLEEPING_BAGS',
                  totalRemainingDemand: 40,
                  totalAvailableStock: 18,
                  netDeficit: 22,
                  criticalShelterCount: 1,
                  riskLevel: 'SEVERE',
                },
              ],
              topRecommendations: [],
              recentNotifications: [],
              recentAuditEvents: [],
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({}),
        };
      })
    );

    render(<App />);
    await waitFor(() => {
      expect(
        screen.getByText(/Simulated Winter-Relief Dataset Active/i)
      ).toBeInTheDocument();
    });
    expect(screen.getByText('364')).toBeInTheDocument();
    expect(
      screen.getByText(/Cold-Wave Supply Deficit Detected/i)
    ).toBeInTheDocument();
  });

  it('hides simulated demo login cards and shows AWS Cognito guidance when /health returns aws mode', async () => {
    window.history.pushState({}, '', '/auth');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        if (String(input).includes('/health')) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({ mode: 'aws' }),
          };
        }
        return {
          ok: false,
          status: 401,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ error: { message: 'Unauthorized' } }),
        };
      })
    );

    render(<App />);
    await waitFor(() => {
      expect(
        screen.getByText(/AWS Cognito Production Mode/i)
      ).toBeInTheDocument();
    });
    expect(screen.queryByText(/Simulated Demo Access/i)).not.toBeInTheDocument();
  });
});
