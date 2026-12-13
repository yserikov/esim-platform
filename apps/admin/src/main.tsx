import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { Banners, Promos, Pushes } from './campaign-pages';
import { Friends, Orders, Overview, Person, ProgramSettings, Savings, Users, type PageTools } from './core-pages';
import { useDemoData } from './data';
import { Kit } from './kit';
import { Audit, OrderDetail, Rates, Roles, Support } from './operations-pages';
import { Empty, Icon } from './ui';
import './styles.css';

const primary = [
  ['overview', 'Обзор'], ['users', 'Пользователи'], ['orders', 'Заказы eSIM'], ['savings', 'Копилка'],
  ['friends', 'Друзья'], ['promos', 'Промокоды'], ['banners', 'Баннеры'], ['push', 'Пуши'],
  ['settings', 'Настройки программы'],
] as const;
const secondary = [
  ['support', 'Поддержка'], ['rates', 'Страны и тарифы'], ['roles', 'Роли и доступ'], ['audit', 'Журнал действий'], ['kit', 'UI-кит'],
] as const;
const labels = new Map<string, string>([...primary, ...secondary]);

function route() {
  const [, page, detail] = (window.location.hash.slice(1) || '/overview').split('/');
  try { return { page: page || 'overview', detail: detail ? decodeURIComponent(detail) : undefined }; }
  catch { return { page: 'unknown', detail: undefined }; }
}

function App() {
  const [location, setLocation] = useState(route);
  const [data, commit] = useDemoData();
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  return <div className="shell">
    <aside className="sidebar">
      <a className="brand" href="#/overview"><span className="brand-mark" aria-hidden="true">Г</span>Гигнали! Админка</a>
      <nav className="primary-nav" aria-label="Разделы админки">{primary.map(([slug, label]) => <a key={slug} href={'#/' + slug}
        className="nav-link" aria-current={pageKey === slug ? 'page' : undefined}>{label}</a>)}</nav>
      <details className="account-menu" ref={menu}>
        <summary className="account" title="Дополнительные разделы"><span className="avatar">М</span>
          <span className="account-copy"><span>Миша</span><small className="muted">Администратор</small></span>
        </summary>
        <nav className="account-links" aria-label="Дополнительные разделы">
          <small className="muted">Демонстрационные данные</small>
          {secondary.map(([slug, label]) => <a key={slug} href={'#/' + slug} className="nav-link"
            aria-current={pageKey === slug ? 'page' : undefined} onClick={() => { if (menu.current) menu.current.open = false; }}>{label}</a>)}
        </nav>
      </details>
    </aside>
    <main className="content" key={pageKey + '/' + (location.detail ?? '')}>
      <Page page={pageKey} detail={location.detail} data={data} commit={commit} notify={notify} />
    </main>
    {toast && <div className={'toast ' + toast.tone} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <Icon name={toast.tone === 'error' ? 'alert' : 'check'} />{toast.message}
      <button className="icon-button" aria-label="Закрыть уведомление" onClick={() => setToast(null)}><Icon name="x" /></button></div>}
  </div>;
}

function Page({ page, detail, ...tools }: PageTools & { page: string; detail?: string }) {
  switch (page) {
    case 'overview': return <Overview />;
    case 'users': return detail ? <Person {...tools} name={detail} /> : <Users {...tools} />;
    case 'orders': return detail ? <OrderDetail {...tools} number={detail} /> : <Orders {...tools} />;
    case 'savings': return <Savings {...tools} />;
    case 'friends': return <Friends />;
    case 'promos': return <Promos {...tools} newPromo={detail === 'new'} />;
    case 'banners': return <Banners {...tools} />;
    case 'push': return <Pushes {...tools} />;
    case 'settings': return <ProgramSettings {...tools} />;
    case 'support': return <Support {...tools} ticketId={detail} />;
    case 'rates': return <Rates {...tools} />;
    case 'roles': return <Roles {...tools} />;
    case 'audit': return <Audit {...tools} />;
    case 'kit': return <Kit notify={tools.notify} />;
    default: return <Empty title="Страница не найдена"><a className="button" href="#/overview">На обзор</a></Empty>;
  }
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
