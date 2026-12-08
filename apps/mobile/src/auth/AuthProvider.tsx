import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import type { AuthUser, SessionResponse } from '../../../../packages/shared/contracts/auth';
import { AuthApiError, confirmNativeRefresh, deleteAccountAuth, updateProfile, logoutAuth, refreshAuth, sessionClient, verifyEmailCode } from '../api/auth';
import { loadOfflineUser, loadRefreshToken, saveOfflineUser, saveRefreshToken } from './sessionStorage';
import { eraseOfflineOrders } from '../orders/offlineOrders';
import { onUnauthorized } from './unauthorized';

type AuthContextValue = {
  user: AuthUser | null;
  accessToken: string | null;
  loading: boolean;
  expired: boolean;
  offlineUserId: string | null;
  acknowledgeExpiry: () => void;
  restoreError: string | null;
  retryRestore: () => Promise<void>;
  signIn: (challengeId: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  saveProfile: (name: string, avatar: string | null) => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | null>(null);
const refreshDelay = (session: SessionResponse) => Math.max(10_000, (session.expires_in - 30) * 1000);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);
  const [offlineUserId, setOfflineUserId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const sessionRef = useRef<SessionResponse | null>(null);
  const refreshAt = useRef(0);
  const pendingRefresh = useRef<Promise<void> | null>(null);
  const signingOut = useRef(false);

  const accept = useCallback(async (next: SessionResponse) => {
    if (sessionClient === 'native') {
      if (!next.refresh_token) throw new Error('Не удалось сохранить вход. Попробуйте ещё раз.');
      await saveRefreshToken(next.refresh_token);
    }
    sessionRef.current = next;
    refreshAt.current = Date.now() + refreshDelay(next);
    setSession(next);
    setExpired(false);
    setOfflineUserId(next.user.id);
    await saveOfflineUser(next.user.id).catch(() => {});
    setRestoreError(null);
  }, []);

  const restore = useCallback((): Promise<void> => {
    if (pendingRefresh.current) return pendingRefresh.current;
    if (signingOut.current) return Promise.resolve();
    const work = (async () => {
      const remembered = await loadOfflineUser().catch(() => null);
      try {
        const token = await loadRefreshToken() ?? sessionRef.current?.refresh_token;
        if (sessionClient === 'native' && !token) {
          if (remembered) {
            await saveOfflineUser(null).catch(() => {});
            setExpired(true);
          }
          return;
        }
        if (sessionClient === 'native') setOfflineUserId(remembered);
        const next = await refreshAuth(token);
        await accept(next);
        if (sessionClient === 'native' && next.refresh_token) {
          void confirmNativeRefresh(next.refresh_token).catch(() => {});
        }
      } catch (error) {
        if (error instanceof AuthApiError && error.status === 401 && error.code === 'session_expired') {
          await saveRefreshToken(null).catch(() => {});
          await saveOfflineUser(null).catch(() => {});
          setExpired(!!(remembered || sessionRef.current));
          setOfflineUserId(null);
          sessionRef.current = null;
          setSession(null);
          setRestoreError(null);
        } else {
          setRestoreError(error instanceof Error ? error.message : 'Не удалось восстановить вход.');
          throw error;
        }
      } finally {
        setLoading(false);
      }
    })();
    pendingRefresh.current = work;
    void work.finally(() => { pendingRefresh.current = null; }).catch(() => {});
    return work;
  }, [accept]);

  useEffect(() => { void restore().catch(() => {}); }, [restore]);
  useEffect(() => onUnauthorized(token => {
    if (!signingOut.current && sessionRef.current?.access_token === token) void restore().catch(() => {});
  }), [restore]);
  useEffect(() => {
    if (!session) return;
    let stopped = false;
    let renewing = false;
    let timer: ReturnType<typeof setTimeout>;
    const renew = async () => {
      if (renewing || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      clearTimeout(timer);
      renewing = true;
      try { await restore(); }
      catch { if (!stopped) timer = setTimeout(renew, 60_000); }
      finally { renewing = false; }
    };
    timer = setTimeout(renew, Math.max(0, refreshAt.current - Date.now()));
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active' && Date.now() >= refreshAt.current) void renew();
    });
    return () => { stopped = true; clearTimeout(timer); listener.remove(); };
  }, [session, restore]);

  const signIn = useCallback(async (challengeId: string, code: string) => {
    // Finish any startup restoration before accepting a new login.
    await pendingRefresh.current?.catch(() => {});
    const next = await verifyEmailCode(challengeId, code);
    try { await accept(next); }
    catch (error) {
      await logoutAuth(next.access_token, next.refresh_token).catch(() => {});
      throw error;
    }
  }, [accept]);

  const endSession = useCallback(async (deleteAccount = false) => {
    if (signingOut.current) return;
    signingOut.current = true;
    try {
      await pendingRefresh.current?.catch(() => {});
      if (deleteAccount) {
        const current = sessionRef.current;
        if (!current) throw new Error('Войдите в аккаунт');
        await deleteAccountAuth(current.access_token);
        // Server-side revocation has already succeeded even if secure storage is unavailable.
        await saveRefreshToken(null).catch(() => {});
      } else {
        const token = await loadRefreshToken();
        await logoutAuth(sessionRef.current?.access_token || null, token);
        await saveRefreshToken(null);
      }
      eraseOfflineOrders(sessionRef.current?.user.id ?? await loadOfflineUser().catch(() => null));
      await saveOfflineUser(null).catch(() => {});
      sessionRef.current = null;
      setSession(null);
      setOfflineUserId(null);
      setExpired(false);
      setRestoreError(null);
    } catch (error) {
      if (deleteAccount && error instanceof AuthApiError && error.status === 401) {
        signingOut.current = false;
        void restore().catch(() => {});
      }
      throw error;
    } finally { signingOut.current = false; }
  }, [restore]);

  const saveProfile = async (name: string, avatar: string | null) => {
    const current = sessionRef.current;
    if (!current) throw new Error('Войдите в аккаунт');
    const result = await updateProfile(current.access_token, name, avatar);
    if (sessionRef.current?.user.id !== current.user.id) return;
    const next = { ...sessionRef.current, user: result.user };
    sessionRef.current = next;
    setSession(next);
  };

  return <AuthContext.Provider value={{ user: session?.user || null, accessToken: session?.access_token || null, loading, expired, offlineUserId,
    acknowledgeExpiry: () => setExpired(false), restoreError, retryRestore: restore, signIn,
    signOut: () => endSession(), deleteAccount: () => endSession(true), saveProfile }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider is missing');
  return context;
}
