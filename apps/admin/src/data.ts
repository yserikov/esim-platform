import { useEffect, useState } from 'react';
import { banners, orders, promos, savings } from './design-data';

export type Banner = { title: string; caption: string; placement: string; timing: string; audience: string; status: string; tone: string; enabled: boolean };
export type Campaign = { name: string; text: string; audience: string; when: string; status: string };
export type Ticket = { id: string; user: string; subject: string; order: string; status: string; messages: { side: 'customer' | 'operator'; text: string; time: string }[] };
export type AdminData = {
  promos: string[][]; savings: string[][]; orders: string[][]; banners: Banner[]; autoPush: boolean[];
  settings: Record<string, string>; campaigns: Campaign[]; tickets: Ticket[];
  rates: string[][]; roles: { name: string; email: string; role: string; permissions: string[] }[];
  audit: string[][];
};
export type Commit = (action: string, subject: string, update: (data: AdminData) => AdminData) => void;

export const settingsFields = [
  [
    { key: 'percent', name: 'Процент с покупки', initial: '5', unit: '%', hint: 'С живых денег, округляем вниз до рубля', max: 100 },
    { key: 'activation', name: 'Ждём активацию eSIM', initial: '180', unit: 'дней', hint: 'Потом начисление в обработке отменяем' },
    { key: 'lifetime', name: 'Копилка живёт', initial: '12', unit: 'мес', hint: 'С последней покупки' },
  ], [
    { key: 'reward', name: 'Пригласившему за друга', initial: '200', unit: '₽', hint: 'Когда друг потратит порог и eSIM активируется' },
    { key: 'discount', name: 'Скидка другу на первую eSIM', initial: '10', unit: '%', hint: 'Только если код введён до первой покупки', max: 100 },
    { key: 'limit', name: 'Порог трат друга', initial: '500', unit: '₽', hint: 'Живые деньги за активированные eSIM' },
    { key: 'term', name: 'Срок набрать порог', initial: '12', unit: 'мес', hint: 'С ввода кода, потом приглашение сгорает' },
    { key: 'review', name: 'Ручная проверка, друзей в месяц от', initial: '30' },
  ],
];
const permissions = ['Просмотр', 'Начисления', 'Промокоды', 'Настройки'];
export { permissions };

const seed: AdminData = {
  promos: promos.rows, savings: savings.rows, orders: orders.rows,
  banners: banners.banners.map(([title, caption, , timing, audience, status], index) => ({
    title, caption, placement: 'Главная', timing, audience: audience.replace('Кому: ', ''),
    status, tone: ['blue', 'lime', '', 'expired'][index], enabled: index < 3,
  })),
  autoPush: [true, true, true, true, true, false],
  settings: Object.fromEntries(settingsFields.flat().map(field => [field.key, field.initial])),
  campaigns: [
    { name: 'Новогоднее предложение', text: '−20% на eSIM по промокоду NEWYEAR', audience: 'Все пользователи', when: '25 дек, 10:00', status: 'Запланирована' },
    { name: 'Осенняя скидка', text: '10% на следующую eSIM', audience: 'Купили eSIM', when: '1 ноя, 12:00', status: 'Отправлена' },
  ],
  tickets: [
    { id: 'SUP-105', user: 'Аня Ким', subject: 'Интернет не появился', order: '№ 10501', status: 'Новое',
      messages: [{ side: 'customer', text: 'Здравствуйте! Я прилетела в Грузию, но интернет не появился.', time: '5 дек, 14:12' }] },
    { id: 'SUP-104', user: 'Паша Смирнов', subject: 'Установка eSIM', order: '№ 10482', status: 'В работе',
      messages: [{ side: 'customer', text: 'Где найти QR-код для установки?', time: '5 дек, 12:10' },
        { side: 'operator', text: 'QR-код доступен в карточке eSIM на вкладке «Мои eSIM».', time: '5 дек, 12:14' }] },
    { id: 'SUP-103', user: 'Олег Петров', subject: 'Запрос возврата', order: '№ 10411', status: 'Закрыто', messages: [] },
  ],
  rates: [
    ['Грузия', '3 ГБ', '7 дней', '900', '10', 'Активен'], ['Турция', '5 ГБ', '15 дней', '890', '12', 'Активен'],
    ['ОАЭ', '5 ГБ', '15 дней', '1240', '15', 'Активен'], ['Таиланд', '3 ГБ', '7 дней', '760', '10', 'Активен'],
  ],
  roles: [
    { name: 'Миша', email: 'misha@example.test', role: 'Администратор', permissions },
    { name: 'Оператор', email: 'support@example.test', role: 'Поддержка', permissions: ['Просмотр'] },
  ],
  audit: [['5 дек, 12:00', 'Миша', 'Создан промокод', 'WINTER10'], ['4 дек, 17:20', 'Миша', 'Изменены настройки', 'Копилка']],
};

export const dateLabel = () => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
}).format(new Date());

export const rubles = (value: number) => new Intl.NumberFormat('ru-RU').format(value) + ' ₽';

export function useDemoData(actor: string) {
  const [data, setData] = useState<AdminData>(() => {
    try {
      const saved = localStorage.getItem('tursim-admin-demo-v1');
      return saved ? { ...seed, ...JSON.parse(saved) } : seed;
    } catch { return seed; }
  });
  useEffect(() => {
    try { localStorage.setItem('tursim-admin-demo-v1', JSON.stringify(data)); } catch {}
  }, [data]);

  const commit: Commit = (action, subject, update) => {
    const timestamp = dateLabel();
    setData(previous => {
      const next = update(previous);
      return { ...next, audit: [[timestamp, actor, action, subject], ...previous.audit] };
    });
  };
  return [data, commit] as const;
}
