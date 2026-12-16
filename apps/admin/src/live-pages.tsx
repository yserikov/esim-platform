import { useEffect, useState, type ComponentProps } from 'react';

import type { AdminOverview, AdminSupport, AdminUsers } from '../../../packages/shared/contracts/admin-data';
import type { CatalogCategoriesResponse, CatalogTariffsResponse } from '../../../packages/shared/contracts/catalog';
import type { OrdersEnvelope } from '../../../packages/shared/contracts/checkout';
import { Button, Empty, PageHeading, Table } from './ui';

const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
const number = new Intl.NumberFormat('ru-RU');
const columns = (...labels: string[]) => labels.map(label => ({ label, width: null }));
const states: Record<string, string> = {
  pending_payment: 'Ожидает оплаты', paid: 'Оплачен', provisioning: 'В процессе выдачи',
  delivered: 'Выдан', failed: 'Ошибка', cancelled: 'Отменён',
};

function price(amount: number | null, currency: string | null) {
  return amount === null || currency === null
    ? '—' : new Intl.NumberFormat('ru-RU', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
}

function useLiveData<T>(path: string) {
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

export function LiveOverview() {
  const result = useLiveData<AdminOverview>('/overview');
  return <div className="stack">
    <PageHeading copy={['Обзор']} />
    <LiveTable {...result} label="Обзор" columns={columns('Показатель', 'Количество')} rows={result.data ? [
      ['Пользователи', number.format(result.data.users)], ['Диалоги поддержки', number.format(result.data.support_threads)],
    ] : []} />
  </div>;
}

export function LiveUsers({ section }: { section: 'users' | 'orders' | 'support' }) {
  const [offset, setOffset] = useState(0);
  const result = useLiveData<AdminUsers>('/users?offset=' + offset + '&support=' + (section === 'support'));
  const heading = { users: 'Пользователи', orders: 'Заказы eSIM', support: 'Поддержка' }[section];
  return <div className="stack">
    <PageHeading copy={section === 'orders' ? [heading, 'Выберите пользователя, чтобы открыть его заказы.'] : [heading]} />
    <LiveTable {...result} label={heading} empty={section === 'support' ? 'Диалогов пока нет' : 'Пользователей пока нет'}
      columns={columns('Почта', 'Имя', 'Дата регистрации', 'Действие')}
      rows={result.data?.data.map(user => [user.email, user.display_name || '—', date.format(new Date(user.created_at)), '']) ?? []}
      cell={(_, column, __, index) => {
        const id = result.data?.data[index]?.id;
        if (column !== 3 || !id) return;
        return section === 'support' ? <RowLink to={'support/' + id}>Открыть диалог</RowLink>
          : <RowLink to={'orders/' + id}>Открыть заказы</RowLink>;
      }}
    />
    {(offset > 0 || result.data?.has_more) && <div className="actions">
      <Button disabled={offset === 0 || result.loading} onClick={() => setOffset(value => value - 50)}>Назад</Button>
      <Button disabled={!result.data?.has_more} onClick={() => setOffset(value => value + 50)}>Далее</Button>
    </div>}
  </div>;
}

export function LiveOrders({ user }: { user: string }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const result = useLiveData<OrdersEnvelope>('/users/' + encodeURIComponent(user) + '/orders' +
    (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
  const next = result.data?.meta.has_more ? result.data.meta.next_cursor : null;
  return <div className="stack">
    <PageHeading copy={['Заказы пользователя']}><RowLink to="orders">Список пользователей</RowLink></PageHeading>
    <LiveTable {...result} label="Заказы" empty="У пользователя пока нет заказов"
      columns={columns('Номер', 'Направление', 'Сумма', 'Статус', 'Дата заказа')}
      rows={result.data?.data.map(order => [
        String(order.order_number), order.esim.name, price(order.total_amount_minor, order.total_currency),
        states[order.state] ?? order.state, date.format(new Date(order.created_at)),
      ]) ?? []} />
    {(cursors.length > 0 || next) && <div className="actions">
      <Button disabled={!cursors.length || result.loading} onClick={() => setCursors(items => items.slice(0, -1))}>Назад</Button>
      <Button disabled={!next || cursors.includes(next)} onClick={() => { if (next) setCursors(items => [...items, next]); }}>Далее</Button>
    </div>}
  </div>;
}

export function LiveSupport({ user }: { user: string }) {
  const result = useLiveData<AdminSupport>('/users/' + encodeURIComponent(user) + '/support');
  return <div className="stack">
    <PageHeading copy={['Диалог поддержки']}><RowLink to="support">К списку диалогов</RowLink></PageHeading>
    <LiveTable {...result} label="Сообщения" empty="Сообщений пока нет" columns={columns('Отправитель', 'Сообщение', 'Дата')}
      rows={result.data?.data.map(item => [
        item.sender === 'operator' ? 'Поддержка' : 'Пользователь',
        [item.text, item.image ? 'Вложение' : ''].filter(Boolean).join(' · '), date.format(new Date(item.created_at)),
      ]) ?? []} />
  </div>;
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
