import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api';
import type { PublicUser, UserRole } from '../types';

interface AuthContextValue {
  user: PublicUser | null;
  loading: boolean;
  runtimeMode: 'local' | 'aws';
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    role: Exclude<UserRole, 'ADMIN'>;
    city: string;
    phone?: string;
    vehicleType?: string;
  }) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [runtimeMode, setRuntimeMode] = useState<'local' | 'aws'>('local');
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const health = await apiRequest<{ mode: 'local' | 'aws' }>('/health');
      if (health && (health.mode === 'local' || health.mode === 'aws')) {
        setRuntimeMode(health.mode);
      }
    } catch {
      // Preserve default runtimeMode when /health is unreachable in unit tests
    }

    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiRequest<{ user: PublicUser; mode: 'local' | 'aws' }>(
        '/auth/me'
      );
      setUser(res.user);
      setRuntimeMode(res.mode);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{
      token: string;
      user: PublicUser;
      authMode?: string;
      mode?: 'local' | 'aws';
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    if (res.mode) {
      setRuntimeMode(res.mode);
    } else if (res.authMode === 'cognito') {
      setRuntimeMode('aws');
    }
  };

  const register = async (input: {
    name: string;
    email: string;
    password: string;
    role: Exclude<UserRole, 'ADMIN'>;
    city: string;
    phone?: string;
    vehicleType?: string;
  }) => {
    const res = await apiRequest<{
      token: string;
      user: PublicUser;
      authMode?: string;
      mode?: 'local' | 'aws';
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setStoredToken(res.token);
    setUser(res.user);
    if (res.mode) {
      setRuntimeMode(res.mode);
    } else if (res.authMode === 'cognito') {
      setRuntimeMode('aws');
    }
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
  };

  const hasRole = (...roles: UserRole[]) => {
    return user ? roles.includes(user.role) : false;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        runtimeMode,
        login,
        register,
        logout,
        refreshUser,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
