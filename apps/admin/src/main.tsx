import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { AdminAccess } from './admin-auth';
import { LiveCatalog, LiveOrders, LiveOverview, LiveSupport, LiveTariffs, LiveUsers } from './live-pages';
import { Empty, Icon, PageHeading } from './ui';
import './styles.css';

const primary = [
  ['overview', 'Обзор'], ['users', 'Пользователи'], ['orders', 'Заказы eSIM'], ['rates', 'Страны и тарифы'], ['savings', 'Копилка'],
  ['friends', 'Друзья'], ['promos', 'Промокоды'], ['banners', 'Баннеры'], ['push', 'Пуши'],
  ['settings', 'Настройки программы'],
] as const;
const secondary = [
  ['support', 'Поддержка'], ['roles', 'Роли и доступ'], ['audit', 'Журнал действий'],
] as const;
const labels = new Map<string, string>([...primary, ...secondary]);

function route() {
  const [, page, detail] = (window.location.hash.slice(1) || '/overview').split('/');
  try { return { page: page || 'overview', detail: detail ? decodeURIComponent(detail) : undefined }; }
  catch { return { page: 'unknown', detail: undefined }; }
}

function App({ email, logout }: { email: string; logout: () => Promise<void> }) {
  const [location, setLocation] = useState(route);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    const onHashChange = () => {
      setLocation(route());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  useEffect(() => {
    document.title = (labels.get(location.page) ?? 'Страница не найдена') + ' — Гигнали! Админка';
  }, [location.page]);
  useEffect(() => () => { if (timeout.current) clearTimeout(timeout.current); }, []);
  const notify = (message: string, tone: 'success' | 'error' = 'success') => {
    if (timeout.current) clearTimeout(timeout.current);
    setToast({ message, tone });
    timeout.current = setTimeout(() => setToast(null), 4200);
  };
  const pageKey = location.page;
  async function signOut() {
    setSigningOut(true);
    try {
      await logout();
    } catch {
      notify('Не удалось выйти. Попробуйте ещё раз.', 'error');
      setSigningOut(false);
    }
  }

  return <div className="shell">
    <aside className="sidebar">
      <a className="brand" href="#/overview"><span className="brand-mark" aria-hidden="true">Г</span>Гигнали! Админка</a>
      <nav className="primary-nav" aria-label="Разделы админки">{primary.map(([slug, label]) => <a key={slug} href={'#/' + slug}
        className="nav-link" aria-current={pageKey === slug ? 'page' : undefined}>{label}</a>)}</nav>
      <details className="account-menu" ref={menu}>
        <summary className="account" title={email}><span className="avatar" aria-hidden="true">{email[0].toUpperCase()}</span>
          <span className="account-copy"><span className="account-email">{email}</span><small className="muted">Администратор</small></span>
        </summary>
        <nav className="account-links" aria-label="Дополнительные разделы">
          {secondary.map(([slug, label]) => <a key={slug} href={'#/' + slug} className="nav-link"
            aria-current={pageKey === slug ? 'page' : undefined} onClick={() => { if (menu.current) menu.current.open = false; }}>{label}</a>)}
          <button className="button ghost nav-link account-logout" onClick={signOut} disabled={signingOut}>Выйти</button>
        </nav>
      </details>
    </aside>
    <main className="content" key={pageKey + '/' + (location.detail ?? '')}>
      <Page page={pageKey} detail={location.detail} />
    </main>
    {toast && <div className={'toast ' + toast.tone} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <Icon name={toast.tone === 'error' ? 'alert' : 'check'} />{toast.message}
      <button className="icon-button" aria-label="Закрыть уведомление" onClick={() => setToast(null)}><Icon name="x" /></button></div>}
  </div>;
}

function Page({ page, detail }: { page: string; detail?: string }) {
  switch (page) {
    case 'overview': return <LiveOverview />;
    case 'users': return <LiveUsers section="users" />;
    case 'orders': return detail ? <LiveOrders user={detail} /> : <LiveUsers section="orders" />;
    case 'support': return detail ? <LiveSupport user={detail} /> : <LiveUsers section="support" />;
    case 'rates': return detail ? <LiveTariffs esim={detail} /> : <LiveCatalog />;
    default: {
      const title = labels.get(page);
      return title ? <div className="stack"><PageHeading copy={[title]} /><div className="card">
        <Empty title="Источник данных пока не подключён" />
      </div></div> : <Empty title="Страница не найдена"><a className="button" href="#/overview">На обзор</a></Empty>;
    }
  }
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<AdminAccess>{(session, logout) => <App email={session.email} logout={logout} />}</AdminAccess>);
