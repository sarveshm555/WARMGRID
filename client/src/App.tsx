import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { AiIntelligencePage } from './pages/AiIntelligencePage';
import { AllocationPage } from './pages/AllocationPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeliveriesPage } from './pages/DeliveriesPage';
import { InventoryPage } from './pages/InventoryPage';
import { LandingPage } from './pages/LandingPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SheltersPage } from './pages/SheltersPage';
import { VolunteersPage } from './pages/VolunteersPage';

function ProtectedPage({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedPage>
                <DashboardPage />
              </ProtectedPage>
            }
          />
          <Route
            path="/shelters"
            element={
              <ProtectedPage>
                <SheltersPage />
              </ProtectedPage>
            }
          />
          <Route
            path="/inventory"
            element={
              <ProtectedPage>
                <InventoryPage />
              </ProtectedPage>
            }
          />
          <Route
            path="/volunteers"
            element={
              <ProtectedPage>
                <VolunteersPage />
              </ProtectedPage>
            }
          />
          <Route
            path="/allocations"
            element={
              <ProtectedPage>
                <AllocationPage />
              </ProtectedPage>
            }
          />
          <Route
            path="/deliveries"
            element={
              <ProtectedPage>
                <DeliveriesPage />
              </ProtectedPage>
            }
          />
          <Route
            path="/ai"
            element={
              <ProtectedPage>
                <AiIntelligencePage />
              </ProtectedPage>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedPage>
                <ReportsPage />
              </ProtectedPage>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedPage>
                <ProfileSettingsPage />
              </ProtectedPage>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
