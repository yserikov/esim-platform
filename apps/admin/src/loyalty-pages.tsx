import { useState, type FormEvent } from 'react';
import type { AdminFriends, AdminSavings, AdminUser, BonusOperation, ProgramSettings } from '../../../packages/shared/contracts/admin-data';
import * as design from './design-data';
import { formatTableDate, useLiveData } from './live-pages';
import { Badge, Button, Chips, Drawer, Empty, Input, Metrics, Notice, PageHeading, Progress, Table, downloadCsv } from './ui';

const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const name = (user: AdminUser) => user.display_name || user.email;
const bonus = (kopecks: number) => fmt.format(kopecks / 100) + ' б.';
const types = { cashback: 'Кэшбэк', referral: 'Друг', manual: 'Ручная' };
const statuses = { pending: 'В обработке', settled: 'Начислено', cancelled: 'Отменено', spent: 'Списано' };
const friendStatuses = { saving: 'Копит', review: 'На проверке', settled: 'Начислено', expired: 'Сгорело' };

async function mutate<T>(path: string, method: 'POST' | 'PUT', body?: object): Promise<T> {
  const response = await fetch('/api/admin' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || 'Не удалось сохранить данные.');
  return data;
}

export function BonusForm({ data, user, debit, onClose, onDone }: { data: AdminSavings; user?: string; debit: boolean; onClose: () => void; onDone: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [selected, setSelected] = useState(user || data.users[0]?.id || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const title = debit ? 'Списать из копилки' : 'Начислить вручную';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      await mutate('/savings/adjust', 'POST', { id, user_id: selected, amount_kopecks: Math.round(Number(form.get('amount')) * 100) * (debit ? -1 : 1), reason: String(form.get('reason') ?? '').trim() });
      onDone(); onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось сохранить.'); }
    finally { setBusy(false); }
  }
  return <Drawer title={title} onClose={onClose}>
    <form className="drawer-form" onSubmit={submit}><div className="form-stack">
      <label className="field"><span className="field-label">Пользователь</span><span className="field-control"><select required value={selected} disabled={!!user || busy} onChange={event => setSelected(event.target.value)}>{data.users.map(item => <option value={item.id} key={item.id}>{name(item)} · {item.email}</option>)}</select></span></label>
      <p className="muted">Доступно: {bonus(data.balances[selected] ?? 0)}</p>
      <Input label="Сумма" name="amount" type="number" step="0.01" min="0.01" max={debit ? (data.balances[selected] ?? 0)/100 : 1000000} unit="баллов" required disabled={busy} />
      <Input label="Основание" name="reason" maxLength={200} required error={error} disabled={busy} />
      </div><div className="dialog-footer"><Button onClick={onClose} disabled={busy}>Отмена</Button><Button type="submit" variant={debit ? 'danger' : 'primary'} disabled={busy || !selected || (debit && !data.balances[selected])}>{title}</Button></div>
    </form>
  </Drawer>;
}

function savingRow(row: BonusOperation) {
  return [formatTableDate(row.occurred_at), name(row.user), types[row.kind], row.reason, row.esim || '—', (row.amount_kopecks > 0 ? '+' : '') + bonus(row.amount_kopecks), statuses[row.status]];
}

export function LiveSavings({ user }: { user?: string }) {
  const result = useLiveData<AdminSavings>('/savings' + (user ? '?user_id=' + encodeURIComponent(user) : ''));
  const [filter, setFilter] = useState('Все');
  const [action, setAction] = useState<'credit' | 'debit' | null>(null);
  const operations = result.data?.data ?? [];
  const rows = operations.filter(item => filter === 'Все' || filter === types[item.kind] || filter === statuses[item.status]);
  const now = new Date();
  const month = operations.filter(item => { const time = new Date(item.occurred_at); return time.getMonth() === now.getMonth() && time.getFullYear() === now.getFullYear(); });
  const groups = [operations.filter(item => item.status === 'pending'), month.filter(item => item.status === 'settled'), operations.filter(item => item.status === 'spent'), operations.filter(item => item.status === 'cancelled')];
  const metrics = groups.map((group, i) => [['В обработке', 'Начислено за месяц', 'Списано из копилки', 'Отменено'][i], result.data ? bonus(group.reduce((sum, item) => sum + Math.abs(item.amount_kopecks), 0)) : '—', `${group.length} операций`]);
  return <section className="stack">
    {user && <a className="breadcrumb" href="#/savings">Копилка</a>}
    <PageHeading copy={user ? ['Копилка пользователя', result.data?.users[0] ? name(result.data.users[0]) : ''] : design.savings.heading}>
      <Button disabled={!result.data} onClick={() => downloadCsv('savings', design.savings.columns, rows.map(savingRow))}>Выгрузить CSV</Button>
      <Button disabled={!result.data?.enabled || !result.data.users.length} onClick={() => setAction('debit')}>Списать</Button>
      <Button variant="primary" disabled={!result.data?.enabled || !result.data.users.length} onClick={() => setAction('credit')}>Начислить вручную</Button>
    </PageHeading>
    {user && result.data && <Metrics values={[[ 'Доступно в копилке', bonus(result.data.balances[user] ?? 0), 'Баланс пользователя' ]]} highlight={0} />}
    <Metrics values={metrics} />
    <Notice copy={['Бонусы начисляются после подтверждения оплаты', 'При возврате начисленные бонусы списываются. Начисления и ручные операции отражаются в балансе пользователя.']} />
    <Chips options={[...design.savings.filters, 'Списано']} value={filter} onChange={setFilter} label="Операции копилки" divideAt={4} />
    <Table {...design.savings} {...result} label="Операции копилки" rows={rows.map(savingRow)} cell={(value, col, _, index) => {
      const item = rows[index];
      if (col === 1) return <a className="row-link" href={'#/users/' + item.user.id}>{value}</a>;
      if (col === 3 && item.order_id) return <a className="row-link" href={`#/orders/${item.user.id}/${item.order_id}`}>{value}</a>;
    }} />
    {action && result.data && <BonusForm data={result.data} user={user} debit={action === 'debit'} onClose={() => setAction(null)} onDone={result.retry} />}
  </section>;
}

export function LiveFriends() {
  const result = useLiveData<AdminFriends>('/friends');
  const [filter, setFilter] = useState('Все');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string>();
  const data = result.data?.data ?? [];
  const rows = data.filter(item => filter === 'Все' || (filter === 'Копят' ? item.status === 'saving' : friendStatuses[item.status] === filter));
  const goal = result.data?.program.referral_goal ?? 500;
  const stats = [['Ввели код друга', data.length, 'Все приглашения'], ['Копят до ' + goal + ' ₽', data.filter(item => item.status === 'saving').length, 'Подтверждённые покупки'], ['Набрали порог', data.filter(item => item.spent_kopecks >= item.goal_rub * 100).length, 'Достигли цели'], ['На проверке', data.filter(item => item.status === 'review').length, 'Требуют решения администратора']].map(([label, amount, hint]) => [String(label), result.data ? String(amount) : '—', String(hint)]);
  const values = rows.map(item => [name(item.inviter), name(item.friend), formatTableDate(item.created_at), `${fmt.format(item.spent_kopecks/100)} из ${item.goal_rub} ₽`, item.status === 'settled' || item.status === 'review' ? '+' + item.reward_bonuses + ' б.' : '—', friendStatuses[item.status]]);
  async function approve(id: string) { setBusy(id); setError(''); try { await mutate('/friends/' + id + '/approve', 'POST'); result.retry(); } catch (failure) { setError(failure instanceof Error ? failure.message : 'Ошибка'); } finally { setBusy(undefined); } }
  return <section className="stack"><PageHeading copy={['Друзья', 'Кто кого пригласил, сколько друг потратил и когда начисляем бонусы']}><Button disabled={!result.data} onClick={() => downloadCsv('friends', design.friends.columns, values)}>Выгрузить CSV</Button></PageHeading>
    <Metrics values={stats} />
    <Chips options={['Все', 'Копят', 'В обработке', 'Начислено', 'На проверке', 'Сгорело']} disabledOptions={['В обработке']} value={filter} onChange={setFilter} label="Статусы приглашений" />
    {error && <p className="error" role="alert">{error}</p>}
    <Table {...design.friends} {...result} label="Друзья" rows={values} cell={(value, col, _, index) => {
      const item = rows[index];
      if (col === 0 || col === 1) return <a className="row-link" href={'#/users/' + (col === 0 ? item.inviter.id : item.friend.id)}>{value}</a>;
      if (col === 3) return <Progress value={100 * item.spent_kopecks / (item.goal_rub * 100)} label={value} highlight={item.spent_kopecks >= item.goal_rub * 100} />;
      if (col === 5 && item.status === 'review') return <div className="review-action"><Badge label={value} /><Button size="small" variant="ghost" disabled={!!busy} onClick={() => void approve(item.friend.id)}>Подтвердить</Button></div>;
    }} />
    <Notice copy={['Как засчитываем друга', 'Код применяется до первой покупки. Друг получает баллы за первую оплаченную eSIM, пригласивший — бонусы после достижения порога подтверждённых расходов.']} /></section>;
}

const fields: Array<{ key: keyof ProgramSettings; label: string; unit?: string; min: number; max: number; hint: string }>[] = [[
  { key: 'cashback_percent', label: 'Процент с покупки', unit: '%', min: 0, max: 100, hint: 'Начисляется баллами после подтверждения оплаты' },
], [
  { key: 'referral_reward', label: 'Пригласившему за друга', unit: 'баллов', min: 0, max: 1000000, hint: 'После достижения порога расходов' },
  { key: 'friend_percent', label: 'Бонус другу за первую eSIM', unit: '%', min: 0, max: 100, hint: 'Возвращается баллами после оплаты' },
  { key: 'referral_goal', label: 'Порог трат друга', unit: '₽', min: 1, max: 1000000, hint: 'Подтверждённые платежи за eSIM' },
  { key: 'referral_months', label: 'Срок набрать порог', unit: 'мес', min: 1, max: 120, hint: 'С ввода кода' },
  { key: 'review_limit', label: 'Ручная проверка, друзей в месяц от', min: 1, max: 10000, hint: 'Последующие приглашения проверяет администратор' },
]];
export function LiveProgramSettings() {
  const result = useLiveData<ProgramSettings>('/program-settings');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setStatus(''); const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, Number(value)])); try { await mutate('/program-settings', 'PUT', values); setStatus('Настройки сохранены.'); result.retry(); } catch (failure) { setStatus(failure instanceof Error ? failure.message : 'Ошибка сохранения.'); } finally { setBusy(false); } }
  return <section className="stack"><PageHeading copy={design.settings.heading}><Button form="live-program" type="submit" variant="primary" disabled={busy || !result.data}>Сохранить</Button></PageHeading>
    {status && <p role="status">{status}</p>}
    {result.error ? <Empty title={result.error}><Button onClick={result.retry}>Повторить</Button></Empty> : !result.data ? <p className="muted">Загрузка настроек…</p> : <form className="settings-grid" id="live-program" onSubmit={submit} key={JSON.stringify(result.data)}>
      {fields.map((group, i) => <section key={i} className="card form-stack"><h2>{i === 0 ? 'Кэшбэк' : 'Друзья'}</h2>{group.map(({ key, label, unit, min, max, hint }) => <Input key={key} name={key} label={label} unit={unit} hint={hint} type="number" min={min} max={max} step={1} required defaultValue={result.data![key]} disabled={busy} />)}{i === 0 && <>
        <Input label="Ждём активацию eSIM" value="—" unit="дней" hint="Начисление происходит после оплаты" disabled readOnly />
        <Input label="Копилка живёт" value="—" unit="мес" hint="Срок действия баланса пока не настроен" disabled readOnly />
      </>}</section>)}
      <section className="card form-stack"><h2>Правила, которые не выключаются</h2>{[['Начисление после оплаты', 'Кэшбэк возвращается баллами с подтверждённых платежей.'], ['Бонус за первую eSIM', 'Друг получает баллы после оплаты по принятому коду.'], ['Пересчёт при возврате', 'Подтверждённый возврат отменяет соответствующие баллы.'], ['Настройки действуют на будущее', 'Ранее начисленные суммы и условия принятых приглашений сохраняются.']].map(([label, hint]) => <div className="setting-rule" key={label}><span>✓</span><div><h3>{label}</h3><p className="muted">{hint}</p></div></div>)}</section>
    </form>}</section>;
}
