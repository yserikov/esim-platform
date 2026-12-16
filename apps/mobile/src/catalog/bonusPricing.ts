import { plural } from '../tariffs/tariffs';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

export function formatBonuses(amount: number) {
  const unit = Number.isInteger(amount) ? plural(Math.abs(amount), 'бонус', 'бонуса', 'бонусов') : 'бонуса';
  return `${number.format(amount)} ${unit}`;
}

// Until the backend returns a redemption quote, RUB catalog prices are estimates.
export function estimateBonusPrice(amount: number, currency: string, balance: number | null) {
  if (currency !== 'RUB' || !Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) return null;
  const cost = Math.round(amount * 100);
  const remainder = balance === null ? null : Math.round(balance * 100) - cost;
  return {
    cost: cost / 100,
    missing: remainder === null ? null : Math.max(0, -remainder) / 100,
    remainder: remainder === null ? null : Math.max(0, remainder) / 100,
  };
}
