'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { setAccessToken, setOnSessionLost } from '@/lib/api-client';
import {
  loginRequest,
  logoutAllRequest,
  logoutRequest,
  refreshSessionRequest,
  registerRequest,
} from '@/services/auth.service';
import type {
  AuthSubscription,
  AuthUser,
  LoginPayload,
  RegisterPayload,
} from '@/types/auth';

interface AuthContextValue {
  user: AuthUser | null;
  subscription: AuthSubscription | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const AUTH_CHANNEL_NAME = 'flowpilot-auth';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [subscription, setSubscription] = useState<AuthSubscription | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearAuthState = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setSubscription(null);
  }, []);

  const broadcastEvent = useCallback((type: 'logout' | 'login') => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return;
    }
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channel.postMessage({ type });
    channel.close();
  }, []);

  const refreshSession = useCallback(async () => {
    const payload = await refreshSessionRequest();
    if (!payload) {
      clearAuthState();
      return false;
    }
    setUser(payload.user);
    setSubscription(payload.subscription);
    return true;
  }, [clearAuthState]);

  useEffect(() => {
    setOnSessionLost(() => {
      clearAuthState();
    });

    let active = true;
    void refreshSessionRequest().then((payload) => {
      if (!active) {
        return;
      }
      if (payload) {
        setUser(payload.user);
        setSubscription(payload.subscription);
      } else {
        clearAuthState();
      }
      setIsLoading(false);
    });

    let channel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
        if (event.data?.type === 'logout') {
          clearAuthState();
        } else if (event.data?.type === 'login') {
          void refreshSession();
        }
      };
    }

    return () => {
      active = false;
      setOnSessionLost(null);
      channel?.close();
    };
  }, [clearAuthState, refreshSession]);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const session = await loginRequest(payload);
      setUser(session.user);
      setSubscription(session.subscription);
      broadcastEvent('login');
      return session.user;
    },
    [broadcastEvent],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const session = await registerRequest(payload);
      setUser(session.user);
      setSubscription(session.subscription);
      broadcastEvent('login');
    },
    [broadcastEvent],
  );

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      clearAuthState();
      broadcastEvent('logout');
    }
  }, [broadcastEvent, clearAuthState]);

  const logoutAll = useCallback(async () => {
    try {
      await logoutAllRequest();
    } finally {
      clearAuthState();
      broadcastEvent('logout');
    }
  }, [broadcastEvent, clearAuthState]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      subscription,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      logoutAll,
      refreshSession,
    }),
    [user, subscription, isLoading, login, register, logout, logoutAll, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
