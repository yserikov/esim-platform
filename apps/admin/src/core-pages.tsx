import { useState, type FormEvent } from 'react';
import * as design from './design-data';
import { dateLabel, rubles, settingsFields, type AdminData, type Commit } from './data';
import { Badge, Button, Chips, Drawer, Empty, Icon, Input, Metrics, Notice, PageHeading, Progress, Segmented, Table, downloadCsv } from './ui';

export type PageTools = { data: AdminData; commit: Commit; notify: (message: string) => void };
const personId = (name: string) => '#/users/' + encodeURIComponent(name);
const orderId = (number: string) => '#/orders/' + encodeURIComponent(number);
const asNumber = (value: string) => Number(value.replace(/[^\d.-]/g, ''));

export function Overview() {
  const [period, setPeriod] = useState('Неделя');
  const label = { Сегодня: 'за сегодня', Неделя: 'за неделю', Месяц: 'за месяц' }[period];
  const base = design.overview;
  const days = period === 'Сегодня' ? base.days.slice(-1) : period === 'Месяц'
    ? [[470, '1–7', 128], [512, '8–14', 139], [586, '15–21', 159], [630, '22–31', 171]]
    : base.days;
  const periodValues: Record<string, string[]> = { Сегодня: ['80 655 ₽', '95', '218', '91%'], Месяц: ['1 866 102 ₽', '2 198', '4 728', '91%'] };
  const countrySales = period === 'Сегодня' ? [24, 18, 12, 9, 8] : period === 'Месяц'
    ? [525, 386, 337, 226, 190] : base.countries.map(([, count]) => parseInt(count, 10));
  const metrics = base.metrics.slice(0, 4).map(([name, value, hint], i) => [
    name, periodValues[period]?.[i] ?? value, period === 'Неделя' ? hint : label ?? hint,
  ]);
  return <section className="stack">
    <PageHeading copy={base.heading}><Segmented options={['Сегодня', 'Неделя', 'Месяц']} label="Период" value={period} onChange={setPeriod} /></PageHeading>
    <Metrics values={metrics} />
    <div className="chart-grid">
      <section className="card chart" aria-label="График продаж">
        <header className="chart-title"><h2>Продажи по дням</h2><small className="muted">eSIM, шт.</small></header>
        <div className="bars">{days.map(([amount, day, height], index) => <div key={day} className={index === days.length - 1 ? 'bar-item active' : 'bar-item'}>
          <b className="medium">{amount}</b><span style={{ height: Number(height) }} /><p>{day}</p>
        </div>)}</div>
      </section>
      <section className="card chart countries">
        <h2>Топ стран {label}</h2>
        <div className="country-list">{base.countries.map(([name], index) => <div key={name} className="country-item">
          <p>{name}<span className="muted">{countrySales[index]} eSIM</span></p>
          <Progress value={Math.round(100 * countrySales[index] / countrySales[0])} />
        </div>)}</div>
      </section>
    </div>
    <Metrics values={base.metrics.slice(4)} links={{ 0: '#/savings', 1: '#/promos', 2: '#/support' }} />
  </section>;
}

export function Users({ data }: PageTools) {
  const [view, setView] = useState('Все');
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase('ru');
  const records = design.users.rows.filter(row => {
    const referral = [design.users.rows[6][0], design.users.rows[2][0]].includes(row[0]);
    const orders = data.orders.filter(order => order[1] === row[0]).map(order => order[0]);
    const match = [row[0], row[1], ...orders].some(value => value.toLocaleLowerCase('ru').includes(query));
    return match && (view === 'Все' || (view === 'Купили eSIM' && Number(row[2]) > 0) ||
      (view === 'С копилкой' && asNumber(row[3]) > 0) || (view === 'Пришли по ссылке' && referral));
  });
  return <section className="stack">
    <PageHeading copy={design.users.heading}><input className="search" aria-label="Поиск пользователей"
      placeholder="Почта, имя или номер заказа" value={search} onChange={event => setSearch(event.target.value)} type="search" /></PageHeading>
    <Chips options={design.users.filters} label="Фильтр пользователей" value={view} onChange={setView} />
    <Table {...design.users} label="Пользователи" rows={records}
      cell={(value, column) => column === 0 ? <a href={personId(value)} className="row-link">{value}</a> : undefined} />
  </section>;
}

export function Orders({ data }: PageTools) {
  const [view, setView] = useState('Все');
  const rows = data.orders.filter(row => view === 'Все' || view === row[6]);
  return <section className="stack">
    <PageHeading copy={design.orders.heading}><Button onClick={() => downloadCsv('esim-orders', design.orders.columns, rows)}>Выгрузить CSV</Button></PageHeading>
    <Chips options={design.orders.filters} label="Статус заказа" value={view} onChange={setView} />
    <Table {...design.orders} label="Заказы eSIM" rows={rows}
      cell={(value, column) => column === 0 ? <a href={orderId(value)} className="row-link">{value}</a> : undefined} />
    <Notice copy={design.orders.rules[0]} />
  </section>;
}

export function BalanceForm({ name, debit, onClose, commit, notify, available }: {
  name?: string; debit?: boolean; onClose: () => void; commit: Commit; notify: (message: string) => void; available?: number;
}) {
  const [issue, setIssue] = useState('');
  const title = debit ? 'Списать из копилки' : 'Начислить вручную';
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const user = name ?? String(form.get('user'));
    const amount = Number(form.get('amount'));
    const reason = String(form.get('reason') ?? '').trim();
    if (!reason) { setIssue('Укажите основание операции.'); return; }
    if (debit && available !== undefined && amount > available) { setIssue('Сумма превышает доступный баланс.'); return; }
    commit(title, user, previous => ({ ...previous, savings: [
      [dateLabel(), user, 'Ручная', reason, '—', (debit ? '−' : '+') + rubles(amount), debit ? 'Списано' : 'Начислено'], ...previous.savings,
    ] }));
    notify('Операция сохранена в демо');
    onClose();
  }
  return <Drawer title={title} onClose={onClose}>
    <form className="drawer-form" onSubmit={submit}>
      <div className="form-stack">
        {name ? <p>{name}</p> : <label className="field"><span className="field-label">Пользователь</span><span className="field-control">
          <select name="user" required>{design.users.rows.map(([user]) => <option key={user}>{user}</option>)}</select>
        </span></label>}
        <Input label="Сумма" name="amount" type="number" step={1} min={1} max={1_000_000} unit="₽" required />
        <Input label="Основание" name="reason" maxLength={120} required error={issue} />
      </div>
      <div className="dialog-footer"><Button onClick={onClose}>Отмена</Button><Button type="submit" variant={debit ? 'danger' : 'primary'}>{title}</Button></div>
    </form>
  </Drawer>;
}

export function Savings({ data, commit, notify }: PageTools) {
  const [view, setView] = useState('Все');
  const [editing, setEditing] = useState(false);
  const rows = data.savings.filter(row => view === 'Все' || view === row[2] || view === row[6]);
  return <section className="stack">
    <PageHeading copy={design.savings.heading}>
      <Button onClick={() => downloadCsv('savings', design.savings.columns, rows)}>Выгрузить CSV</Button>
      <Button variant="primary" onClick={() => setEditing(true)}>Начислить вручную</Button>
    </PageHeading>
    <Metrics values={design.savings.metrics} />
    <Notice copy={design.savings.rules[0]} />
    <Chips options={design.savings.filters} value={view} label="Операции копилки" onChange={setView} divideAt={4} />
    <Table {...design.savings} label="Операции копилки" rows={rows}
      cell={(value, column) => column === 1 ? <a href={personId(value)} className="row-link">{value}</a> : undefined} />
    {editing && <BalanceForm commit={commit} notify={notify} onClose={() => setEditing(false)} />}
  </section>;
}

export function Person({ name, data, commit, notify }: PageTools & { name: string }) {
  const base = design.person;
  const [view, setView] = useState(base.filters[0]);
  const [action, setAction] = useState<'credit' | 'debit' | null>(null);
  const user = design.users.rows.find(row => row[0] === name);
  if (!user) return <section className="stack"><PageHeading copy={['Пользователь не найден']} /><a href="#/users">Вернуться к пользователям</a></section>;
  const anna = name === base.heading[0];
  const manual = data.savings.filter(row => row[1] === name && row[2] === 'Ручная');
  const adjustments = manual.reduce((sum, row) => sum + (row[6] === 'Списано' ? -1 : 1) * asNumber(row[5]), 0);
  const balance = asNumber(user[3]) + adjustments;
  const metrics = base.metrics.map(([label, amount, hint], i) => [
    label, [rubles(balance), user[4], anna ? amount : String(design.friends.rows.filter(row => row[0] === name).length), user[2]][i],
    anna || i < 2 ? hint : '',
  ]);
  const operations = [...manual.map(row => [row[0], row[2], row[3], row[5], row[6]]),
    ...(anna ? base.rows : design.savings.rows.filter(row => row[1] === name).map(row => [row[0], row[2], row[3], row[5], row[6]]))];
  const purchases = data.orders.filter(row => row[1] === name);
  return <section className="stack">
    <PageHeading copy={anna ? base.heading : [name, user[1]]}>
      <Button onClick={() => setAction('debit')} disabled={balance <= 0}>Списать</Button>
      <Button variant="primary" onClick={() => setAction('credit')}>Начислить вручную</Button>
    </PageHeading>
    <Metrics values={metrics} highlight={0} />
    {anna && <Notice copy={base.rules[0]} />}
    {!anna && user[4] !== '—' && <Notice copy={[`${user[4]} пока нельзя потратить`, design.savings.rules[0][1]]} />}
    <Chips options={base.filters} value={view} onChange={setView} label="Данные пользователя" />
    {view === 'Операции' && <Table {...base} label="Операции пользователя" rows={operations} />}
    {view === 'eSIM' && <Table {...design.orders} label="eSIM пользователя" rows={purchases}
      cell={(value, col) => col === 0 ? <a href={orderId(value)} className="row-link">{value}</a> : undefined} />}
    {view === 'Друзья' && <FriendsTable rows={design.friends.rows.filter(row => row[0] === name)} />}
    {view === 'Промокоды' && <Table {...design.orders} label="Заказы по промокодам" rows={purchases.filter(row => row[3].startsWith('Промокод'))} />}
    {action && <BalanceForm name={name} available={balance} debit={action === 'debit'} commit={commit} notify={notify} onClose={() => setAction(null)} />}
  </section>;
}

function FriendsTable({ rows }: { rows: string[][] }) {
  return <Table {...design.friends} label="Друзья" rows={rows} cell={(value, col) => {
    if (col === 0) return <a className="row-link" href={personId(value)}>{value}</a>;
    if (col === 3) {
      const spent = parseInt(value, 10);
      return <Progress value={Math.min(100, Math.max(2, spent / 5))} label={value} highlight={spent >= 500} />;
    }
  }} />;
}

export function Friends() {
  const [view, setView] = useState('Все');
  const rows = design.friends.rows.filter(row => view === 'Все' || (view === 'Копят' ? row[5] === 'Копит' : row[5] === view));
  return <section className="stack">
    <PageHeading copy={design.friends.heading}><Button onClick={() => downloadCsv('friends', design.friends.columns, rows)}>Выгрузить CSV</Button></PageHeading>
    <Metrics values={design.friends.metrics} />
    <Chips options={design.friends.filters} label="Статусы приглашений" value={view} onChange={setView} />
    <FriendsTable rows={rows} />
    <Notice copy={design.friends.rules[0]} />
  </section>;
}

export function ProgramSettings({ data, commit, notify }: PageTools) {
  const formId = 'program-settings';
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, String(value)]));
    commit('Изменены настройки', 'Настройки программы', previous => ({ ...previous, settings: values }));
    notify('Настройки сохранены в демо');
  }
  return <section className="stack">
    <PageHeading copy={design.settings.heading}><Button form={formId} type="submit" variant="primary">Сохранить</Button></PageHeading>
    <form className="settings-grid" id={formId} onSubmit={submit}>
      {settingsFields.map((group, i) => <section key={i} className="card form-stack">
        <h2>{i === 0 ? 'Кэшбэк' : 'Друзья'}</h2>
        {group.map(field => <Input key={field.key} label={field.name} name={field.key} type="number" min={0} max={field.max}
          step={1} defaultValue={data.settings[field.key]} unit={field.unit} hint={field.hint} required />)}
      </section>)}
      <section className="card form-stack">
        <h2>Правила, которые не выключаются</h2>
        {design.settings.rules.map(([title, description]) => <div className="setting-rule" key={title}>
          <span aria-hidden="true">✓</span><div><h3>{title}</h3><p className="muted">{description}</p></div>
        </div>)}
      </section>
    </form>
  </section>;
}
