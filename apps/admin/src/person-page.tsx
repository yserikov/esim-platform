import { useState } from 'react';
import type { AdminFriends, AdminOrders, AdminSavings } from '../../../packages/shared/contracts/admin-data';
import * as design from './design-data';
import { formatTableDate, OrderTable, useLiveData } from './live-pages';
import { BonusForm } from './loyalty-pages';
import { Button, Chips, Metrics, Notice, PageHeading, Progress, Table } from './ui';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const bonus = (kopecks: number) => `${number.format(kopecks / 100)} б.`;
const statuses = { pending: 'В обработке', settled: 'Начислено', cancelled: 'Отменено', spent: 'Списано' };
const friendStatuses = { saving: 'Копит', review: 'На проверке', settled: 'Начислено', expired: 'Сгорело' };

export function LivePerson({ user }: { user: string }) {
  const savings = useLiveData<AdminSavings>('/savings?user_id=' + encodeURIComponent(user));
  const orders = useLiveData<AdminOrders>('/orders?user_id=' + encodeURIComponent(user));
  const friends = useLiveData<AdminFriends>('/friends');
  const [view, setView] = useState('Операции');
  const [action, setAction] = useState<'credit' | 'debit' | null>(null);
  const account = savings.data?.users.find(item => item.id === user) ?? orders.data?.data[0]?.user;
  const balance = savings.data?.balances[user];
  const pending = savings.data?.data.filter(item => item.status === 'pending').reduce((total, item) => total + item.amount_kopecks, 0);
  const purchases = orders.data?.data.filter(item => item.payment_state === 'captured');
  const spent = purchases?.filter(item => item.currency === 'RUB').reduce((total, item) => total + item.total_amount, 0);
  const invites = friends.data?.data.filter(item => item.inviter.id === user);
  const settled = invites?.filter(item => item.status === 'settled').length;
  const saving = invites?.filter(item => item.status === 'saving').length;
  const operations = savings.data?.data ?? [];
  const orderById = new Map(orders.data?.data.map(item => [item.id, item]));
  return <section className="stack">
    <PageHeading copy={[account ? account.display_name || account.email : 'Пользователь', account ? `${account.email}, в приложении с ${new Date(account.created_at).toLocaleDateString('ru-RU', {day: 'numeric', month: 'long', year: 'numeric'})}` : 'Загрузка данных…']}>
      <Button disabled={!savings.data?.enabled || !balance} onClick={() => setAction('debit')}>Списать</Button>
      <Button variant="primary" disabled={!savings.data?.enabled} onClick={() => setAction('credit')}>Начислить вручную</Button>
    </PageHeading>
    <Metrics highlight={0} values={[
      ['Доступно в копилке', balance === undefined ? '—' : bonus(balance), 'Баланс пользователя'],
      ['В обработке', pending === undefined ? '—' : bonus(pending), 'Начисления ещё недоступны'],
      ['Друзей пригласили', invites === undefined ? '—' : number.format(invites.length), invites ? `засчитано ${settled}, копят ${saving}` : 'Данные недоступны'],
      ['Покупок', purchases === undefined ? '—' : number.format(purchases.length), spent === undefined ? 'Данные недоступны' : `на ${number.format(spent)} ₽`],
    ]} />
    <Notice copy={[pending ? `${bonus(pending)} пока нельзя потратить` : 'Баланс копилки', 'Доступные бонусы учитываются отдельно от начислений в обработке. При возврате соответствующие бонусы списываются.']} />
    <div className="row-between person-navigation"><Chips options={design.person.filters} label="Данные пользователя" value={view} onChange={setView} />
      <div className="actions"><a className="button" href={'#/support/' + user}>Написать</a><a className="button" href={'#/orders/' + user}>Все заказы</a><a className="breadcrumb" href="#/users">К пользователям</a></div>
    </div>
    {view === 'Операции' && <Table {...design.person} {...savings} label="Операции пользователя" rows={operations.map(item => [
      formatTableDate(item.occurred_at), item.reason, item.order_id ? (orderById.has(item.order_id) ? `Заказ № ${orderById.get(item.order_id)!.order_number}` : 'Заказ eSIM') : item.esim || '—', (item.amount_kopecks > 0 ? '+' : '') + bonus(item.amount_kopecks), statuses[item.status],
    ])} cell={(value, col, _, index) => col === 2 && operations[index].order_id ? <a className="row-link" href={`#/orders/${user}/${operations[index].order_id}`}>{value}</a> : undefined} />}
    {view === 'eSIM' && <OrderTable orders={orders.data?.data ?? []} {...orders} />}
    {view === 'Друзья' && <Table {...design.friends} {...friends} label="Приглашённые друзья" rows={(invites ?? []).map(item => [
      account?.display_name || account?.email || '—', item.friend.display_name || item.friend.email, formatTableDate(item.created_at), `${number.format(item.spent_kopecks / 100)} из ${item.goal_rub} ₽`, item.status === 'settled' ? `+${item.reward_bonuses} б.` : '—', friendStatuses[item.status],
    ])} cell={(value, col, _, index) => {
      const item = invites![index];
      if (col === 1) return <a className="row-link" href={'#/users/' + item.friend.id}>{value}</a>;
      if (col === 3) return <Progress value={100 * item.spent_kopecks / (item.goal_rub * 100)} label={value} highlight={item.spent_kopecks >= item.goal_rub * 100} />;
      if (col === 5 && item.status === 'review') return <a className="row-link" href="#/friends">На проверке</a>;
    }} />}
    {view === 'Промокоды' && <Table {...design.promos} label="Промокоды пользователя" rows={[]} empty="Источник данных о промокодах пока не подключён" />}
    {action && savings.data && <BonusForm data={savings.data} user={user} debit={action === 'debit'} onClose={() => setAction(null)} onDone={savings.retry} />}
  </section>;
}
