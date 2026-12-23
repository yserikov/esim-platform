import { useEffect, useState, type ComponentProps, type FormEvent } from 'react';

import type { AdminOrder, AdminOrders, AdminOrderStatus, AdminOverview, AdminSavings, AdminFriends, AdminSupport, AdminSupportThreads, AdminUser, AdminUsers } from '../../../packages/shared/contracts/admin-data';
import type { SupportMessageRequest } from '../../../packages/shared/contracts/support';
import type { CatalogCategoriesResponse, CatalogTariffsResponse } from '../../../packages/shared/contracts/catalog';
import { Badge, Button, Chips, Drawer, Empty, Metrics, Notice, PageHeading, Progress, Segmented, Table, downloadCsv } from './ui';
import { orders as ordersDesign, users as usersDesign } from './design-data';

const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
export function formatTableDate(value: string) {
  const time = new Date(value);
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short',
    ...(time.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit' }).format(time);
}
const number = new Intl.NumberFormat('ru-RU');
const columns = (...labels: string[]) => labels.map(label => ({ label, width: null }));
const orderStatuses: Record<AdminOrderStatus, string> = {
  not_activated: 'Не активирована', active: 'Активна', finished: 'Закончилась', refunded: 'Возврат',
  pending_payment: 'Ожидает оплаты', paid: 'Оплачен', provisioning: 'В процессе выдачи',
  failed: 'Ошибка', cancelled: 'Отменён', unknown: 'Уточняется',
};
const paymentStates: Record<string, string> = {
  pending: 'Ожидает оплаты', authorizing: 'Авторизация', authorized: 'Авторизован',
  captured: 'Оплачено', failed: 'Ошибка оплаты', refunded: 'Возвращено',
};
const cashbackStates = { pending: 'В обработке', settled: 'Начислено', cancelled: 'Отменено', refunded: 'Списано при возврате' };
const orderExportColumns = [...ordersDesign.columns, { label: 'ICCID', width: 210, right: false }];
const orderNotice = ['Бонусы начисляются после подтверждения оплаты', 'Сумма берётся из журнала начислений. При подтверждённом возврате начисленные бонусы списываются.'];

function price(amount: number | null, currency: string | null) {
  return amount === null || currency === null
    ? '—' : new Intl.NumberFormat('ru-RU', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
}

export function useLiveData<T>(path: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch('/api/admin' + path, { signal: controller.signal, cache: 'no-store' });
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok) setResult({ path, data: body });
        else setResult({ path, error: body?.error?.message || 'Не удалось загрузить данные.' });
      } catch {
        if (!controller.signal.aborted) setResult({ path, error: 'Не удалось связаться с сервером.' });
      }
    }
    void read();
    return () => controller.abort();
  }, [path, attempt]);
  const current = result?.path === path ? result : undefined;
  return { data: current?.data, error: current?.error, loading: !current,
    retry: () => { setResult(undefined); setAttempt(value => value + 1); } };
}

function LiveTable(props: ComponentProps<typeof Table>) {
  if (!props.loading && !props.error && !props.rows.length) {
    return <div className="card"><Empty title={props.empty ?? 'Записей пока нет'} /></div>;
  }
  return <Table {...props} />;
}

function RowLink({ to, children }: { to: string; children: string }) {
  return <a className="row-link" href={'#/' + to}>{children}</a>;
}

const calendarDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });
const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' });
const dayMillis = 24 * 60 * 60 * 1000;
const bonus = (kopecks: number) => `${number.format(kopecks / 100)} б.`;
const isPaid = (order: AdminOrder) => order.payment_state === 'captured';
const userName = (user: AdminUser) => user.display_name || user.email;

function startOfDay(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
}

export function LiveOverview() {
  const [period, setPeriod] = useState('Неделя');
  const summary = useLiveData<AdminOverview>('/overview');
  const orders = useLiveData<AdminOrders>('/orders');
  const users = useLiveData<AdminUsers>('/users?all_users=true');
  const savings = useLiveData<AdminSavings>('/savings');
  const friends = useLiveData<AdminFriends>('/friends');
  const now = new Date();
  const days = period === 'Сегодня' ? 1 : period === 'Неделя' ? 7 : 30;
  const start = startOfDay(now, 1 - days);
  const end = startOfDay(now, 1);
  const paid = orders.data?.data.filter(isPaid);
  const sold = paid?.filter(order => Date.parse(order.created_at) >= start && Date.parse(order.created_at) < end);
  const rubOrders = sold?.filter(order => order.currency === 'RUB');
  const revenue = rubOrders?.reduce((sum, order) => sum + order.total_amount, 0);
  const newUsers = users.data?.data.filter(user => Date.parse(user.created_at) >= start && Date.parse(user.created_at) < end);
  const referred = friends.data && newUsers?.filter(user => friends.data!.data.some(item => item.friend.id === user.id)).length;
  const oldOrders = paid?.filter(order => Date.parse(order.created_at) <= now.getTime() - 7 * dayMillis);
  const activated = oldOrders?.filter(order => order.activated_at || order.status === 'active' || order.status === 'finished').length;
  const pending = savings.data?.data.filter(item => item.status === 'pending');
  const pendingAmount = pending?.reduce((sum, item) => sum + item.amount_kopecks, 0);
  const periodLabel = period === 'Сегодня' ? 'за сегодня' : period === 'Неделя' ? 'за неделю' : 'за 30 дней';
  const buckets = Array.from({ length: Math.ceil(days / (days === 30 ? 5 : 1)) }, (_, i) => {
    const offset = (days === 30 ? 5 : 1) * i;
    const bucketStart = startOfDay(now, 1 - days + offset);
    const bucketEnd = startOfDay(now, Math.min(1, 1 - days + offset + (days === 30 ? 5 : 1)));
    return { label: days === 7 ? weekday.format(new Date(bucketStart)).replace(/^./, char => char.toLocaleUpperCase('ru')) : shortDate.format(new Date(bucketStart)),
      count: sold?.filter(order => Date.parse(order.created_at) >= bucketStart && Date.parse(order.created_at) < bucketEnd).length ?? 0 };
  });
  const mostSales = Math.max(1, ...buckets.map(bucket => bucket.count));
  const countryCounts = new Map<string, number>();
  sold?.forEach(order => countryCounts.set(order.esim.name, (countryCounts.get(order.esim.name) ?? 0) + 1));
  const countries = [...countryCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return <section className="stack">
    <PageHeading copy={['Обзор', calendarDate.format(now) + ', сегодня']}>
      <Segmented options={['Сегодня', 'Неделя', 'Месяц']} label="Период" value={period} onChange={setPeriod} />
    </PageHeading>
    <Metrics values={[
      ['Выручка', revenue === undefined ? '—' : price(revenue, 'RUB'), 'Оплаченные заказы в ₽ ' + periodLabel],
      ['Продано eSIM', sold === undefined ? '—' : number.format(sold.length), rubOrders?.length && revenue !== undefined ? 'средний чек ' + price(revenue / rubOrders.length, 'RUB') : 'Средний чек —'],
      ['Новых пользователей', newUsers === undefined ? '—' : number.format(newUsers.length), referred === undefined ? 'По коду друга —' : `из них по коду друга ${number.format(referred)}`],
      ['Активировано', oldOrders?.length && activated !== undefined ? `${Math.round(100 * activated / oldOrders.length)}%` : '—', 'eSIM, купленные 7+ дней назад'],
    ]} />
    <div className="chart-grid">
      <section className="card chart" aria-label="График продаж">
        <header className="chart-title"><h2>Продажи по дням</h2><small className="muted">eSIM, шт.</small></header>
        {orders.error ? <div className="chart-empty"><p className="muted">{orders.error}</p><Button onClick={orders.retry}>Повторить</Button></div>
          : orders.loading ? <div className="chart-empty muted">Загрузка продаж…</div>
          : <div className="bars">{buckets.map((bucket, index) => <div key={bucket.label} className={index === buckets.length - 1 ? 'bar-item active' : 'bar-item'}>
            <b className="medium">{bucket.count}</b><span style={{ height: Math.max(2, 171 * bucket.count / mostSales) }} /><p>{bucket.label}</p>
          </div>)}</div>}
      </section>
      <section className="card chart countries"><h2>Топ стран {periodLabel}</h2>
        <div className="country-list">{countries.length ? countries.map(([name, count]) => <div key={name} className="country-item">
          <p>{name}<span className="muted">{count} eSIM</span></p><Progress value={100 * count / countries[0][1]} />
        </div>) : <div className="muted chart-country-empty">{orders.loading ? 'Загрузка…' : orders.error ? 'Данные недоступны' : 'Продаж за период нет'}</div>}</div>
      </section>
    </div>
    <Metrics values={[
      ['В обработке в копилках', pendingAmount === undefined ? '—' : bonus(pendingAmount), pending ? `${pending.length} начислений` : 'Данные копилки недоступны'],
      ['Промокодом куплено', '—', 'Источник промокодов не подключён'],
      ['Ждут ответа поддержки', summary.data ? number.format(summary.data.support_waiting) : '—', summary.data ? `${summary.data.support_waiting_hour} дольше часа` : 'Данные недоступны'],
    ]} links={{ 0: '#/savings', 1: '#/promos', 2: '#/support' }} />
  </section>;
}

export function LiveUsers({ section }: { section: 'users' | 'support' }) {
  const [page, setPage] = useState(0);
  const [view, setView] = useState('Все');
  const [search, setSearch] = useState('');
  const result = useLiveData<AdminUsers>('/users?all_users=true&support=' + (section === 'support'));
  const orders = useLiveData<AdminOrders>('/orders');
  const savings = useLiveData<AdminSavings>('/savings');
  const friends = useLiveData<AdminFriends>('/friends');
  const byUser = new Map<string, AdminOrder[]>();
  orders.data?.data.forEach(order => {
    const items = byUser.get(order.user.id) ?? [];
    items.push(order); byUser.set(order.user.id, items);
  });
  const pending = new Map<string, number>();
  savings.data?.data.filter(item => item.status === 'pending').forEach(item => pending.set(item.user.id, (pending.get(item.user.id) ?? 0) + item.amount_kopecks));
  const invited = new Set(friends.data?.data.map(item => item.friend.id));
  const query = search.trim().toLocaleLowerCase('ru');
  const filters = usersDesign.filters;
  const records = (result.data?.data ?? []).filter(user => {
    const purchases = (byUser.get(user.id) ?? []).filter(isPaid);
    const match = [user.display_name, user.email, ...(byUser.get(user.id) ?? []).map(order => String(order.order_number))].some(value => value.toLocaleLowerCase('ru').includes(query.replace(/^№\s*/, '')));
    return match && (view === 'Все' || (view === 'Купили eSIM' && purchases.length > 0) ||
      (view === 'С копилкой' && (savings.data?.balances[user.id] ?? 0) > 0) || (view === 'Пришли по ссылке' && invited.has(user.id)));
  });
  const visible = records.slice(page * 50, (page + 1) * 50);
  const filterUnavailable = (view === 'Купили eSIM' && !orders.data) || (view === 'С копилкой' && !savings.data) || (view === 'Пришли по ссылке' && !friends.data);
  const heading = section === 'support' ? 'Поддержка' : 'Пользователи';
  return <section className="stack">
    <PageHeading copy={[heading, result.data ? `${number.format(result.data.data.length)} человек` : '—']}>
      <input className="search" type="search" aria-label="Поиск пользователей" placeholder="Почта, имя или номер заказа" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} />
    </PageHeading>
    <Chips options={filters} disabledOptions={["Заблокированы"]} label="Фильтр пользователей" value={view} onChange={value => { setView(value); setPage(0); }} />
    <Table {...usersDesign} {...result} retry={() => { result.retry(); if (view === 'Купили eSIM') orders.retry(); if (view === 'С копилкой') savings.retry(); if (view === 'Пришли по ссылке') friends.retry(); }} loading={result.loading || (filterUnavailable && (orders.loading || savings.loading || friends.loading))}
      error={result.error || (filterUnavailable && !(orders.loading || savings.loading || friends.loading) ? 'Данные выбранного фильтра недоступны' : undefined)} label={heading}
      rows={visible.map(user => [userName(user), user.email,
        orders.data ? String((byUser.get(user.id) ?? []).filter(isPaid).length) : '—',
        savings.data ? bonus(savings.data.balances[user.id] ?? 0) : '—', pending.get(user.id) ? bonus(pending.get(user.id)!) : '—',
        user.last_login_at ? shortDate.format(new Date(user.last_login_at)) : '—'])}
      empty={query || view !== 'Все' ? 'Пользователи не найдены' : 'Пользователей пока нет'}
      cell={(value, column, _, index) => column === 0 ? <RowLink to={'users/' + visible[index].id}>{value}</RowLink> : undefined} />
    {(page > 0 || records.length > 50) && <div className="actions">
      <Button disabled={page === 0} onClick={() => setPage(value => value - 1)}>Назад</Button>
      <span className="muted">{page + 1} из {Math.max(1, Math.ceil(records.length / 50))}</span>
      <Button disabled={(page + 1) * 50 >= records.length} onClick={() => setPage(value => value + 1)}>Далее</Button>
    </div>}
  </section>;
}

function tariffAmount(order: AdminOrder) {
  const { amount, unit } = order.tariff.data_amount;
  const localized: Record<string, string> = { GB: 'ГБ', MB: 'МБ', KB: 'КБ' };
  return amount > 0 ? `${number.format(amount)} ${localized[unit] ?? unit}` : '—';
}

function cashbackAmount(order: AdminOrder) {
  return order.cashback_kopecks === null ? '—' : `+${number.format(order.cashback_kopecks / 100)}`;
}

function orderRow(order: AdminOrder) {
  return [
    `№ ${order.order_number}`, order.user.display_name || order.user.email,
    `${order.esim.name}, ${tariffAmount(order)}`, paymentStates[order.payment_state] ?? 'Уточняется',
    price(order.total_amount, order.currency), cashbackAmount(order), orderStatuses[order.status], order.iccid || '—',
  ];
}

export function OrderTable({ orders, ...state }: { orders: AdminOrder[] } & Pick<ComponentProps<typeof Table>, 'loading' | 'error' | 'retry' | 'empty'>) {
  return <Table {...ordersDesign} {...state} label="Заказы eSIM" rows={orders.map(orderRow)}
    cell={(value, column, _, index) => {
      const order = orders[index];
      if (column === 0) return <RowLink to={`orders/${order.user.id}/${order.id}`}>{value}</RowLink>;
      if (column === 1) return <RowLink to={'users/' + order.user.id}>{value}</RowLink>;
      if (column === 2) return <div className="order-plan"><span>{value}</span>{order.iccid && <small className="muted" title="ICCID">ICCID <span className="iccid-value">{order.iccid}</span></small>}</div>;
      if (column === 3) return <span title="Поставщик передаёт состояние платежа. Способ оплаты недоступен.">{value}</span>;
      if (column === 5) return <span title={order.cashback_state ? cashbackStates[order.cashback_state] : 'Нет начисления'}>{value}</span>;
    }} />;
}

export function LiveOrders({ user }: { user?: string }) {
  const [filter, setFilter] = useState('Все');
  const [page, setPage] = useState(0);
  const result = useLiveData<AdminOrders>('/orders' + (user ? '?user_id=' + encodeURIComponent(user) : ''));
  const filtered = (result.data?.data ?? []).filter(order => filter === 'Все' || orderStatuses[order.status] === filter);
  const visible = filtered.slice(page * 50, (page + 1) * 50);
  const heading = user ? ['Заказы пользователя', result.data?.data[0]?.user.display_name || result.data?.data[0]?.user.email || 'Покупки, активации и возвраты'] : ordersDesign.heading;
  return <section className="stack">
    {user && <a className="breadcrumb" href="#/orders">Заказы eSIM</a>}
    <PageHeading copy={heading}>
      <Button onClick={() => { setPage(0); result.retry(); }} disabled={result.loading}>Обновить</Button>
      <Button disabled={!result.data || result.loading} onClick={() => downloadCsv('esim-orders', orderExportColumns, filtered.map(orderRow))}>Выгрузить CSV</Button>
    </PageHeading>
    <Chips options={ordersDesign.filters} label="Статус заказа" value={filter} onChange={value => { setFilter(value); setPage(0); }} />
    <OrderTable orders={visible} loading={result.loading} error={result.error} retry={result.retry}
      empty={filter === 'Все' ? 'Заказов пока нет' : 'Заказов с таким статусом нет'} />
    {filtered.length > 50 && <div className="actions">
      <Button disabled={page === 0} onClick={() => setPage(value => value - 1)}>Назад</Button>
      <span className="muted">{page + 1} из {Math.ceil(filtered.length / 50)}</span>
      <Button disabled={(page + 1) * 50 >= filtered.length} onClick={() => setPage(value => value + 1)}>Далее</Button>
    </div>}
    <Notice copy={result.data?.cashback_enabled === false
      ? ['Начисление бонусов пока не включено на сервере', 'Таблица показывает суммы из существующего журнала. После включения бонусы будут начисляться по действующему правилу после оплаты.']
      : orderNotice} />
  </section>;
}

function Iccid({ value }: { value: string | null }) {
  const [copyStatus, setCopyStatus] = useState('');
  if (!value) return <span className="muted">Не передан поставщиком</span>;
  const iccid = value;
  async function copy() {
    try {
      await navigator.clipboard.writeText(iccid);
      setCopyStatus('Скопировано');
    } catch { setCopyStatus('Выделите и скопируйте ICCID вручную'); }
  }
  return <div className="iccid-details">
    <span className="iccid-value">{value}</span>
    <Button onClick={copy}>Скопировать ICCID</Button>
    {copyStatus && <small className="muted" role="status">{copyStatus}</small>}
  </div>;
}

export function LiveOrderDetail({ user, orderId }: { user: string; orderId: string }) {
  const result = useLiveData<AdminOrder>(`/users/${encodeURIComponent(user)}/orders/${encodeURIComponent(orderId)}`);
  const [refund, setRefund] = useState(false);
  const order = result.data;
  const canRequestRefund = order?.status === 'not_activated' && order.payment_state === 'captured';
  const formatDate = (value: string | null) => value ? date.format(new Date(value)) : '—';
  if (!order) return <section className="stack"><a className="breadcrumb" href="#/orders">Заказы eSIM</a>
    <PageHeading copy={['Заказ eSIM']} />
    <LiveTable {...result} label="Заказ" columns={columns('Параметр', 'Значение')} rows={[]} />
  </section>;
  const events = [
    ['Заказ создан', formatDate(order.created_at), 'Выполнено'],
    ...(order.activated_at ? [['Активация', formatDate(order.activated_at), 'Выполнено']] : []),
    ...(order.expires_at && new Date(order.expires_at).getTime() <= Date.now() ? [['Срок действия истёк', formatDate(order.expires_at), 'Закончилась']] : []),
    ['Текущее состояние eSIM', 'Поставщик', orderStatuses[order.status]],
    ...(order.cashback_state ? [['Бонусы', 'Журнал начислений', cashbackStates[order.cashback_state]]] : []),
  ];
  return <section className="stack">
    <a className="breadcrumb" href="#/orders">Заказы eSIM</a>
    <PageHeading copy={[`Заказ № ${order.order_number}`, order.user.display_name || order.user.email]}>
      <Button onClick={result.retry}>Обновить</Button>
      <Button variant="danger" disabled={!canRequestRefund} onClick={() => setRefund(true)}>Вернуть деньги</Button>
    </PageHeading>
    <div className="settings-grid detail-layout">
      <section className="card form-stack"><h2>Параметры eSIM</h2>
        <dl className="det-grid"><dt>Страна</dt><dd>{order.esim.name}</dd><dt>Тариф</dt><dd>{tariffAmount(order)} · {order.tariff.duration.amount} {order.tariff.duration.unit === 'day' ? 'дн.' : order.tariff.duration.unit}</dd>
          <dt>Поставщик</dt><dd>SDK eSIM</dd><dt>ICCID</dt><dd><Iccid value={order.iccid} /></dd><dt>Статус</dt><dd><Badge label={orderStatuses[order.status]} /></dd>
          <dt>Активация</dt><dd>{formatDate(order.activated_at)}</dd><dt>Действует до</dt><dd>{formatDate(order.expires_at)}</dd></dl>
      </section>
      <section className="card form-stack"><h2>Оплата</h2>
        <dl className="det-grid"><dt>Пользователь</dt><dd>{order.user.email}</dd><dt>Состояние</dt><dd>{paymentStates[order.payment_state] ?? 'Уточняется'}</dd>
          <dt>Способ оплаты</dt><dd>Не передаётся поставщиком</dd><dt>Сумма</dt><dd>{price(order.total_amount, order.currency)}</dd>
          <dt>Бонусы</dt><dd>{cashbackAmount(order)}{order.cashback_state && ` · ${cashbackStates[order.cashback_state]}`}</dd></dl>
      </section>
    </div>
    <h2>История статусов</h2>
    <Table columns={columns('Событие', 'Дата / источник', 'Статус')} rows={events} label="История статусов заказа" />
    {refund && <Drawer title="Вернуть деньги" centered onClose={() => setRefund(false)}>
      <p>Заказ № {order.order_number}, {price(order.total_amount, order.currency)}.</p>
      <div className="form-stack"><strong>ICCID eSIM</strong><Iccid value={order.iccid} /></div>
      <p className="muted">Поставщик пока не предоставляет API для возврата денег. Операцию можно оформить через его кабинет. После подтверждения возврата статус и начисления обновятся.</p>
      <div className="dialog-footer"><Button onClick={() => setRefund(false)}>Закрыть</Button></div>
    </Drawer>}
  </section>;
}

const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxImageBytes = 4 * 1024 * 1024;

function ChatAttachment({ url, sender }: { url: string; sender: 'customer' | 'operator' }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="actions">
    <Button onClick={() => setFailed(false)}>Повторить загрузку фото</Button>
    <a className="chat-attachment" href={url} target="_blank" rel="noreferrer">Открыть оригинал</a>
  </div>;
  return <a className="chat-attachment" href={url} target="_blank" rel="noreferrer" aria-label="Открыть фотографию в полном размере">
    <img src={url} alt={sender === 'customer' ? 'Фото клиента' : 'Фото поддержки'} onError={() => setFailed(true)} />
  </a>;
}

export function LiveSupport({ user }: { user: string }) {
  const path = '/api/admin/users/' + encodeURIComponent(user) + '/support';
  const [messages, setMessages] = useState<AdminSupport['data'] | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState<{ name: string; preview: string; base64: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(path, { signal: controller.signal, cache: 'no-store' });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error?.message || 'Не удалось загрузить диалог.');
        if (controller.signal.aborted) return;
        setMessages(body.data);
        setError('');
        const unread = (body.data as AdminSupport['data']).filter(item => item.sender === 'customer' && !item.read_at).map(item => item.id);
        if (unread.length) await fetch(path + '/read', { method: 'POST', signal: controller.signal,
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message_ids: unread }) });
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Ошибка загрузки.'); }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 5000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [path, refresh]);
  function selectImage(file: File | undefined) {
    if (!file) return;
    setActionError('');
    if (!acceptedImageTypes.includes(file.type) || file.size === 0 || file.size > maxImageBytes) {
      setActionError('Выберите изображение JPEG, PNG или WebP до 4 МБ.');
      return;
    }
    const reader = new FileReader();
    setReading(true);
    reader.onload = () => {
      const preview = String(reader.result);
      setAttachment({ name: file.name, preview, base64: preview.slice(preview.indexOf(',') + 1) });
      setReading(false);
    };
    reader.onerror = () => { setActionError('Не удалось прочитать изображение.'); setReading(false); };
    reader.readAsDataURL(file);
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if ((!draft.trim() && !attachment) || sending || reading || messages === null) return;
    setSending(true);
    setActionError('');
    try {
      const payload: SupportMessageRequest = { text: draft.trim(), image_base64: attachment?.base64 };
      const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message || (response.status === 413 ? 'Изображение слишком большое.' : 'Не удалось отправить ответ.'));
      setMessages(previous => previous?.some(item => item.id === body.id) ? previous : [...(previous ?? []), body]);
      setDraft(''); setAttachment(null); setRefresh(value => value + 1);
    } catch (failure) { setActionError(failure instanceof Error ? failure.message : 'Не удалось отправить ответ.'); }
    finally { setSending(false); }
  }
  return <section className="stack">
    <a className="breadcrumb" href="#/support">Поддержка</a>
    <PageHeading copy={['Диалог поддержки', 'Переписка с пользователем']}><RowLink to={'savings/' + user}>Начислить баллы</RowLink><RowLink to={'orders/' + user}>Заказы и возвраты</RowLink><Button onClick={() => setRefresh(value => value + 1)}>Обновить</Button></PageHeading>
    <section className="card form-stack support-chat">
      {error && <p className="error" role="alert">{error}</p>}
      {messages === null ? <p className="muted">Загрузка диалога…</p> : messages.length === 0 ? <Empty title="Сообщений пока нет" /> : messages.map(item =>
        <div className={'chat-message ' + item.sender} key={item.id}>
          <strong>{item.sender === 'operator' ? 'Поддержка' : 'Клиент'}</strong>
          {item.text && <p>{item.text}</p>}
          {item.image && <ChatAttachment url={`${path}/${item.id}/image`} sender={item.sender} />}
          <small className="muted">{date.format(new Date(item.created_at))}{item.sender === 'operator' && item.read_at ? ' · Прочитано' : ''}</small>
        </div>)}
      <form className="form-stack" onSubmit={send}>
        <label className="field"><span className="field-label">Ответ клиенту</span><span className="field-control"><textarea rows={4} maxLength={2000} disabled={sending} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Напишите сообщение…" /></span></label>
        {attachment && <div className="attachment-preview">
          <img src={attachment.preview} alt="Фото перед отправкой" />
          <span>{attachment.name}</span>
          <Button disabled={sending || reading} onClick={() => setAttachment(null)}>Удалить фото</Button>
        </div>}
        {actionError && <p className="error" role="alert">{actionError}</p>}
        <div className="actions">
          <label className="button secondary attachment-picker">
            {reading ? 'Читаем фото…' : 'Прикрепить фото'}
            <input type="file" aria-label="Прикрепить фото" accept={acceptedImageTypes.join(',')} disabled={sending || reading || messages === null}
              onChange={event => { selectImage(event.target.files?.[0]); event.target.value = ''; }} />
          </label>
          <Button type="submit" variant="primary" disabled={sending || reading || (!draft.trim() && !attachment) || messages === null}>{sending ? 'Отправляем…' : 'Отправить'}</Button>
        </div>
      </form>
    </section>
  </section>;
}

export function LiveSupportThreads() {
  const [offset, setOffset] = useState(0);
  const result = useLiveData<AdminSupportThreads>('/support?offset=' + offset);
  return <section className="stack"><PageHeading copy={['Поддержка', 'Диалоги с пользователями']}><Button onClick={result.retry}>Обновить</Button></PageHeading>
    <Table {...result} columns={columns('Пользователь', 'Последнее сообщение', 'Дата', 'Непрочитано', 'Действие')} label="Диалоги поддержки" empty="Диалогов пока нет"
      rows={result.data?.data.map(thread => [thread.user.display_name || thread.user.email, thread.last_message || 'Вложение', date.format(new Date(thread.last_at)), String(thread.unread_count), '']) ?? []}
      cell={(_, col, __, index) => col === 4 ? <RowLink to={'support/' + result.data!.data[index].user.id}>Открыть диалог</RowLink> : undefined} />
    {(offset > 0 || result.data?.has_more) && <div className="actions"><Button disabled={!offset || result.loading} onClick={() => setOffset(value => value - 50)}>Назад</Button><Button disabled={!result.data?.has_more} onClick={() => setOffset(value => value + 50)}>Далее</Button></div>}
  </section>;
}

export function LiveCatalog() {
  const result = useLiveData<CatalogCategoriesResponse>('/catalog');
  const entries = result.data?.data.flatMap(group => group.esims.map(esim => ({ esim, category: group.title }))) ?? [];
  return <div className="stack">
    <PageHeading copy={['Страны и тарифы']} />
    <LiveTable {...result} label="Каталог eSIM" empty="Каталог поставщика пуст" columns={columns('Направление', 'Категория', 'Цена от')}
      rows={entries.map(({ esim, category }) => [esim.display_name, category, price(esim.min_price_amount, esim.min_price_currency)])}
      cell={(value, column, _, index) => column === 0 ? <RowLink to={'rates/' + encodeURIComponent(entries[index].esim.id)}>{value}</RowLink> : undefined} />
    {result.data?.meta?.has_more && <p className="muted">Показана первая страница каталога поставщика.</p>}
  </div>;
}

export function LiveTariffs({ esim }: { esim: string }) {
  const result = useLiveData<CatalogTariffsResponse>('/catalog/' + encodeURIComponent(esim) + '/tariffs');
  return <div className="stack">
    <PageHeading copy={[result.data?.data.esim.display_name ?? 'Тарифы']}><RowLink to="rates">К каталогу</RowLink></PageHeading>
    <LiveTable {...result} label="Тарифы" empty="Для направления пока нет тарифов"
      columns={columns('Тариф', 'Трафик', 'Срок', 'Цена')}
      rows={result.data?.data.tariffs.map(item => [
        item.display_name, item.is_unlimited ? 'Безлимит' : item.data_amount.amount + ' ' + item.data_amount.unit,
        item.duration.amount + ' ' + item.duration.unit, price(item.price_amount_minor, item.price_currency),
      ]) ?? []} />
  </div>;
}
