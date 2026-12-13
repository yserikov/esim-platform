import { useState, type FormEvent } from 'react';
import { BalanceForm, type PageTools } from './core-pages';
import { dateLabel, permissions, rubles } from './data';
import { Badge, Button, Chips, Drawer, Empty, Field, Input, PageHeading, Table, downloadCsv, type Column } from './ui';

const detailColumns = (...labels: string[]): Column[] => labels.map((label, index) => ({ label, width: index === 0 ? null : 150, right: label === 'Статус' }));
const supportColumns: Column[] = [
  { label: 'Обращение', width: 130 }, { label: 'Тема', width: null }, { label: 'Пользователь', width: 190 },
  { label: 'Заказ', width: 130 }, { label: 'Статус', width: 130, right: true },
];

function RefundDialog({ number, data, commit, notify, onClose }: PageTools & { number: string; onClose: () => void }) {
  const order = data.orders.find(row => row[0] === number);
  const eligible = order?.[6] === 'Не активирована';
  return <Drawer title="Вернуть деньги" centered onClose={onClose}>
    <article className="form-stack">
      <p>{eligible ? `Оформить возврат ${order[4]} по заказу ${number}? Начисление в обработке будет отменено.`
        : 'Возврат доступен только до активации eSIM.'}</p>
      <p className="muted">Действие сохранится в демонстрационной истории.</p>
    </article>
    <div className="dialog-footer"><Button onClick={onClose}>Отмена</Button>
      <Button variant="danger" disabled={!eligible} onClick={() => {
        commit('Оформлен возврат', number, previous => ({
          ...previous, orders: previous.orders.map(row => row[0] === number ? [...row.slice(0, 5), '—', 'Возврат'] : row),
          savings: previous.savings.map(row => row[3].includes(number) && row[6] === 'В обработке'
            ? [...row.slice(0, 4), 'Возврат до активации', row[5], 'Отменено'] : row),
        }));
        notify('Возврат сохранён в демо');
        onClose();
      }}>Подтвердить возврат</Button></div>
  </Drawer>;
}

export function OrderDetail({ number, ...tools }: PageTools & { number: string }) {
  const [refund, setRefund] = useState(false);
  const row = tools.data.orders.find(item => item[0] === number);
  if (!row) return <Empty title="Заказ не найден"><a className="button" href="#/orders">Заказы eSIM</a></Empty>;
  const [, user, plan, payment, amount, cashback, status] = row;
  const [country, tariff] = plan.split(', ');
  return <section className="stack">
    <a className="breadcrumb" href="#/orders">Заказы eSIM</a>
    <PageHeading copy={[`Заказ ${number}`, user]}>
      <Button variant="danger" disabled={status !== 'Не активирована'} onClick={() => setRefund(true)}>Вернуть деньги</Button>
    </PageHeading>
    <div className="settings-grid detail-layout">
      <section className="card form-stack">
        <h2>Параметры eSIM</h2>
        <dl className="det-grid"><dt>Страна</dt><dd>{country}</dd><dt>Тариф</dt><dd>{tariff}</dd>
          <dt>Поставщик</dt><dd>SDK eSIM</dd><dt>Активация</dt><dd><Badge label={status} /></dd></dl>
      </section>
      <section className="card form-stack">
        <h2>Оплата</h2>
        <dl className="det-grid"><dt>Способ</dt><dd>{payment}</dd><dt>Сумма</dt><dd>{amount}</dd><dt>Кэшбэк</dt><dd>{cashback}</dd></dl>
      </section>
    </div>
    <h2>История статусов</h2>
    <Table columns={detailColumns('Событие', 'Источник', 'Статус')} rows={[
      ['Покупка оформлена', 'Оплата', 'Выполнено'],
      ['Состояние eSIM', 'Поставщик', status],
    ]} label="История статусов заказа" />
    {refund && <RefundDialog number={number} {...tools} onClose={() => setRefund(false)} />}
  </section>;
}

export function Support({ ticketId, ...tools }: PageTools & { ticketId?: string }) {
  const [view, setView] = useState('Все');
  if (ticketId) return <TicketDetail {...tools} id={ticketId} />;
  const rows = tools.data.tickets.filter(ticket => view === 'Все' || ticket.status === view)
    .map(ticket => [ticket.id, ticket.subject, ticket.user, ticket.order, ticket.status]);
  return <section className="stack">
    <PageHeading copy={['Поддержка', 'Обращения пользователей']} />
    <Chips options={['Все', 'Новое', 'В работе', 'Закрыто']} value={view} onChange={setView} label="Статус обращения" />
    <Table columns={supportColumns} rows={rows} label="Обращения" cell={(value, col, row) => col === 0 || col === 1
      ? <a href={'#/support/' + row[0]} className="row-link">{value}</a> : undefined} />
  </section>;
}

function TicketDetail({ id, ...tools }: PageTools & { id: string }) {
  const [dialog, setDialog] = useState<'balance' | 'refund' | null>(null);
  const [draft, setDraft] = useState('');
  const ticket = tools.data.tickets.find(item => item.id === id);
  if (!ticket) return <Empty title="Обращение не найдено"><a className="button" href="#/support">Назад к списку</a></Empty>;
  const closed = ticket.status === 'Закрыто';
  const canRefund = tools.data.orders.some(row => row[0] === ticket.order && row[6] === 'Не активирована');
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || closed) return;
    const time = dateLabel();
    tools.commit('Ответ на обращение', id, previous => ({ ...previous, tickets: previous.tickets.map(item => item.id === id ? {
      ...item, status: 'В работе', messages: [...item.messages, { side: 'operator', text, time }],
    } : item) }));
    setDraft('');
    tools.notify('Ответ сохранён в демо');
  }
  return <section className="stack">
    <a className="breadcrumb" href="#/support">Поддержка</a>
    <PageHeading copy={[ticket.subject, `${ticket.id} · ${ticket.user}`]}>
      <Button onClick={() => setDialog('balance')}>Начислить</Button>
      <Button variant="danger" disabled={!canRefund} onClick={() => setDialog('refund')}>Вернуть деньги</Button>
    </PageHeading>
    <div className="support-detail">
      <section className="card form-stack"><h2>Переписка</h2>
        <div className="conversation">
          {ticket.messages.map((message, index) => <article className={message.side} key={index}>
            <p>{message.text}</p><small className="muted">{message.time}</small>
          </article>)}
          {!ticket.messages.length && <Empty title="Сообщений пока нет" />}
        </div>
        <form className="form-stack" onSubmit={send}>
          <Field label="Ответ клиенту"><textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3}
            maxLength={2000} disabled={closed} placeholder="Сообщение" /></Field>
          <div className="actions"><Button type="submit" variant="primary" disabled={!draft.trim() || closed}>Отправить</Button></div>
        </form>
      </section>
      <aside className="card form-stack"><h2>Обращение</h2><Badge label={ticket.status} />
        <dl className="det-grid"><dt>Клиент</dt><dd><a className="row-link" href={'#/users/' + encodeURIComponent(ticket.user)}>{ticket.user}</a></dd>
          <dt>Заказ</dt><dd><a className="row-link" href={'#/orders/' + encodeURIComponent(ticket.order)}>{ticket.order}</a></dd></dl>
        <Button onClick={() => tools.commit(closed ? 'Возобновлено обращение' : 'Закрыто обращение', id, previous => ({
          ...previous, tickets: previous.tickets.map(item => item.id === id ? { ...item, status: closed ? 'В работе' : 'Закрыто' } : item),
        }))}>{closed ? 'Возобновить' : 'Закрыть обращение'}</Button>
      </aside>
    </div>
    {dialog === 'balance' && <BalanceForm {...tools} name={ticket.user} onClose={() => setDialog(null)} />}
    {dialog === 'refund' && <RefundDialog {...tools} number={ticket.order} onClose={() => setDialog(null)} />}
  </section>;
}

const rateColumns = detailColumns('Страна', 'Пакет', 'Срок', 'Цена', 'Наценка', 'Статус');
export function Rates({ data, commit, notify }: PageTools) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const original = editing === null ? null : data.rates[editing];
  const rows = data.rates.filter(row => row[0].toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru').trim()));
  return <section className="stack">
    <PageHeading copy={['Страны и тарифы', 'Цены и наценки на пакеты eSIM']}>
      <input className="search" type="search" placeholder="Поиск по стране" aria-label="Поиск по стране" value={query} onChange={event => setQuery(event.target.value)} />
    </PageHeading>
    <Table columns={rateColumns} rows={rows} label="Страны и тарифы" cell={(value, col, row) => {
      if (col === 0) return <button className="text-button row-link" onClick={() => setEditing(data.rates.indexOf(row as string[]))}>{value}</button>;
      if (col === 3) return rubles(Number(value));
      if (col === 4) return value + '%';
    }} />
    {original && <Drawer title="Редактировать тариф" onClose={() => setEditing(null)}>
      <form className="drawer-form" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const row = [...original.slice(0, 3), String(fields.get('price')), String(fields.get('markup')), String(fields.get('status'))];
        commit('Изменён тариф', original[0] + ', ' + original[1], previous => ({
          ...previous, rates: previous.rates.map((item, index) => index === editing ? row : item),
        }));
        setEditing(null);
        notify('Тариф сохранён в демо');
      }}>
        <div className="form-stack"><p>{original[0]}, {original[1]} · {original[2]}</p>
          <Input name="price" label="Цена" type="number" min={0} defaultValue={original[3]} unit="₽" required />
          <Input name="markup" label="Наценка" type="number" min={0} defaultValue={original[4]} unit="%" required />
          <Field label="Статус"><select name="status" defaultValue={original[5]}><option>Активен</option><option>Выключен</option></select></Field>
        </div>
        <div className="dialog-footer"><Button onClick={() => setEditing(null)}>Отмена</Button><Button type="submit" variant="primary">Сохранить</Button></div>
      </form>
    </Drawer>}
  </section>;
}

const rolesColumns = detailColumns('Администратор', 'Почта', 'Роль', 'Доступ');
export function Roles({ data, commit, notify }: PageTools) {
  const [editing, setEditing] = useState<number | null>(null);
  const selected = editing === null ? null : data.roles[editing];
  const rows = data.roles.map(role => [role.name, role.email, role.role, role.permissions.join(', ')]);
  return <section className="stack">
    <PageHeading copy={['Роли и доступ', 'Администраторы и разрешения']} />
    <Table columns={rolesColumns} rows={rows} label="Роли и доступ" cell={(value, col, _, index) => col === 0
      ? <button className="text-button row-link" onClick={() => setEditing(index)}>{value}</button> : undefined} />
    {selected && <Drawer title="Права администратора" onClose={() => setEditing(null)}>
      <form className="drawer-form" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const role = { ...selected, role: String(fields.get('role')), permissions: fields.getAll('permission').map(String) };
        commit('Изменены права доступа', selected.name, previous => ({
          ...previous, roles: previous.roles.map((item, index) => index === editing ? role : item),
        }));
        setEditing(null);
        notify('Права сохранены в демо');
      }}>
        <div className="form-stack">
          <p>{selected.name} · {selected.email}</p>
          <Input name="role" label="Роль" defaultValue={selected.role} required />
          {permissions.map(permission => <label className="wrap" key={permission}><input type="checkbox" name="permission"
            value={permission} defaultChecked={selected.permissions.includes(permission)} />{permission}</label>)}
        </div>
        <div className="dialog-footer"><Button onClick={() => setEditing(null)}>Отмена</Button><Button type="submit" variant="primary">Сохранить</Button></div>
      </form>
    </Drawer>}
  </section>;
}

export function Audit({ data }: PageTools) {
  const [query, setQuery] = useState('');
  const columns = detailColumns('Время', 'Администратор', 'Действие', 'Объект');
  const rows = data.audit.filter(row => row.some(value => value.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru').trim())));
  return <section className="stack">
    <PageHeading copy={['Журнал действий', 'История изменений в админке']}>
      <Button onClick={() => downloadCsv('audit', columns, rows)}>Выгрузить CSV</Button>
    </PageHeading>
    <input className="search" aria-label="Поиск по журналу" placeholder="Действие или администратор" type="search" value={query} onChange={event => setQuery(event.target.value)} />
    <Table columns={columns} rows={rows} label="Журнал действий" />
  </section>;
}
