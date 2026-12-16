import { useFocusEffect } from '@react-navigation/native';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import type { SavingsBalance } from '../../../../packages/shared/contracts/savings';
import { ApiRequestError, requestApi } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { useOnline } from '../service/connectivity';

type State = { status: 'loading' | 'unavailable' | 'error' } | { status: 'ready'; amount: number; data: SavingsBalance };
type Result = { owner: string; state: State; loadedAt: number };

const maxAge = 30_000;
const SavingsContext = createContext<{ state: State; refresh: (force?: boolean) => void } | null>(null);

export function SavingsBalanceProvider({ children }: PropsWithChildren) {
  const { accessToken, user } = useAuth();
  const online = useOnline();
  const owner = user?.id;
  const [result, setResult] = useState<Result | null>(null);
  const latest = useRef<Result | null>(null);
  const pending = useRef<AbortController | null>(null);

  const refresh = useCallback((force = false) => {
    if (!owner || !accessToken || !online || pending.current) return;
    const previous = latest.current?.owner === owner ? latest.current : null;
    const hasBalance = previous?.state.status === 'ready' || previous?.state.status === 'unavailable';
    if (!force && hasBalance && Date.now() - previous.loadedAt < maxAge) return;
    const controller = new AbortController();
    pending.current = controller;
    const publish = (state: State) => {
      if (controller.signal.aborted || (state.status === 'error' && hasBalance)) return;
      const next = { owner, state, loadedAt: Date.now() };
      latest.current = next;
      setResult(next);
    };
    if (!hasBalance) publish({ status: 'loading' });
    void requestApi<SavingsBalance>('/api/me/savings', controller.signal, accessToken)
      .then(data => {
        const amount = data.available_bonuses ?? (data.available_kopecks === undefined ? data.amount_rub : data.available_kopecks / 100);
        publish(Number.isFinite(amount) ? { status: 'ready', amount, data } : { status: 'error' });
      })
      .catch(error => publish({ status: error instanceof ApiRequestError && error.code === 'savings_unavailable' ? 'unavailable' : 'error' }))
      .finally(() => { if (pending.current === controller) pending.current = null; });
  }, [owner, accessToken, online]);

  useEffect(() => {
    if (latest.current && latest.current.owner !== owner) {
      latest.current = null;
      setResult(null);
    }
    refresh();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [owner, refresh]);

  const state: State = result && result.owner === owner && result.state.status !== 'loading'
    ? result.state : { status: online ? 'loading' : 'error' };
  return <SavingsContext.Provider value={{ state, refresh }}>{children}</SavingsContext.Provider>;
}

export function useSavingsBalance(freshOnFocus = false) {
  const balance = useContext(SavingsContext);
  if (!balance) throw new Error('SavingsBalanceProvider is missing');
  const { state, refresh } = balance;
  useFocusEffect(useCallback(() => { refresh(freshOnFocus); }, [refresh, freshOnFocus]));
  return { state, reload: () => refresh(true) };
}
