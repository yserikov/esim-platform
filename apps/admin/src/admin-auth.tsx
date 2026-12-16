import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import type { AdminSession } from '../../../packages/shared/contracts/admin-auth';

type Challenge = { challenge_id: string; email: string; resend_after_seconds: number };

class AuthRequestError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfter: number = 0) {
    super(message);
  }
}

async function authRequest<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/admin/auth' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
    signal,
    redirect: 'error',
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new AuthRequestError(response.status, data?.error?.message || 'Вход временно недоступен.',
      data?.error?.retry_after_seconds);
  }
  return response.status === 204 ? undefined as T : response.json();
}

function message(error: unknown) {
  return error instanceof AuthRequestError ? error.message : 'Не удалось связаться с сервером. Попробуйте ещё раз.';
}

function LoginPanel({ title, children }: { title: string; children: ReactNode }) {
  return <main className="login">
    <div className="card login-panel">
      <div className="brand"><span className="brand-mark" aria-hidden="true">Г</span>Гигнали! Админка</div>
      <h1>{title}</h1>
      {children}
    </div>
  </main>;
}

function LoginForm({ onLogin }: { onLogin: (session: AdminSession) => void }) {
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const secondsLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (currentTime >= resendAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  function delayResend(seconds: number) {
    const currentTime = Date.now();
    setNow(currentTime);
    setResendAt(currentTime + seconds * 1000);
  }

  async function sendCode() {
    setBusy(true);
    setError('');
    try {
      const next = await authRequest<Challenge>('/email/send-code', { email: challenge?.email ?? email.trim() });
      setChallenge(next);
      setCode('');
      delayResend(next.resend_after_seconds);
    } catch (failure) {
      setError(message(failure));
      if (challenge && failure instanceof AuthRequestError && failure.retryAfter) delayResend(failure.retryAfter);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!challenge) {
      await sendCode();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const session = await authRequest<AdminSession>('/email/verify', { challenge_id: challenge.challenge_id, code });
      onLogin(session);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  function changeEmail() {
    setChallenge(null);
    setCode('');
    setError('');
    setResendAt(0);
  }

  return <LoginPanel title="Вход для администратора">
    <form className="login-form" onSubmit={submit}>
      {challenge ? <>
        <p className="muted">Введите шестизначный код из письма на {challenge.email}.</p>
        <label className="field" key={challenge.challenge_id}>
          <span className="field-label">Код из письма</span>
          <span className="field-control"><input name="code" inputMode="numeric" autoComplete="one-time-code"
            autoFocus pattern="[0-9]{6}" maxLength={6} required value={code}
            onChange={event => setCode(event.target.value)} disabled={busy} /></span>
        </label>
      </> : <label className="field" key="email">
        <span className="field-label">Почта администратора</span>
        <span className="field-control"><input name="email" type="email" autoComplete="email" autoFocus
          required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={busy} /></span>
      </label>}
      {error && <p className="login-error" role="alert">{error}</p>}
      <button className="button primary large" disabled={busy}>{challenge ? 'Войти' : 'Получить код'}</button>
      {challenge && <div className="login-actions">
        <button className="button ghost small" type="button" onClick={changeEmail} disabled={busy}>Изменить почту</button>
        <button className="button ghost small" type="button" onClick={sendCode} disabled={busy || secondsLeft > 0}>
          {secondsLeft ? `Отправить через ${secondsLeft} с` : 'Отправить ещё раз'}
        </button>
      </div>}
    </form>
  </LoginPanel>;
}

export function AdminAccess({ children }: {
  children: (session: AdminSession, logout: () => Promise<void>) => ReactNode;
}) {
  const [session, setSession] = useState<AdminSession | null>();
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    document.title = 'Вход — Гигнали! Админка';
    const controller = new AbortController();
    authRequest<AdminSession>('/session', undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) setSession(result);
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof AuthRequestError && error.status === 401) setSession(null);
      else setFailure(message(error));
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!session) {
      document.title = 'Вход — Гигнали! Админка';
      return;
    }
    const timer = window.setTimeout(() => setSession(null), Math.max(0, session.expires_at * 1000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  async function logout() {
    await authRequest<void>('/logout', {});
    setSession(null);
  }

  if (session) return children(session, logout);
  if (failure) return <LoginPanel title="Вход для администратора">
    <p className="login-error" role="alert">{failure}</p>
    <button className="button primary" onClick={() => { setFailure(''); setAttempt(value => value + 1); }}>Повторить</button>
  </LoginPanel>;
  if (session === undefined) return <LoginPanel title="Вход для администратора"><p role="status">Проверяем сессию…</p></LoginPanel>;
  return <LoginForm onLogin={setSession} />;
}
