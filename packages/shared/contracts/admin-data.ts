import type { OrderListItem } from './checkout';
import type { SupportMessage } from './support';

export type AdminOverview = { users: number; support_threads: number; support_waiting: number; support_waiting_hour: number };

export type AdminUser = { id: string; email: string; display_name: string; created_at: string; last_login_at?: string | null };
export type AdminUsers = { data: AdminUser[]; has_more: boolean };

export type AdminOrderStatus = 'not_activated' | 'active' | 'finished' | 'refunded' |
  'pending_payment' | 'paid' | 'provisioning' | 'failed' | 'cancelled' | 'unknown';

export type AdminOrder = {
  id: string;
  order_number: number;
  user: AdminUser;
  esim: OrderListItem['esim'];
  iccid: string | null;
  tariff: OrderListItem['tariff'];
  total_amount: number;
  currency: string;
  payment_state: string;
  status: AdminOrderStatus;
  cashback_kopecks: number | null;
  cashback_state: 'pending' | 'settled' | 'cancelled' | 'refunded' | null;
  created_at: string;
  activated_at: string | null;
  expires_at: string | null;
};

export type AdminOrders = { data: AdminOrder[]; cashback_enabled: boolean };

export type AdminSupport = { data: SupportMessage[] };

export type AdminSupportThreads = { data: Array<{ user: AdminUser; last_message: string; last_at: string; unread_count: number }>; has_more: boolean };

export type ProgramSettings = {
  cashback_percent: number; friend_percent: number; referral_reward: number;
  referral_goal: number; referral_months: number; review_limit: number;
};
export type BonusOperation = {
  id: string; user: AdminUser; kind: 'cashback' | 'referral' | 'manual';
  amount_kopecks: number; status: 'pending' | 'settled' | 'cancelled' | 'spent';
  reason: string; esim: string | null; order_id: string | null; occurred_at: string;
};
export type AdminSavings = { data: BonusOperation[]; users: AdminUser[]; balances: Record<string, number>; enabled: boolean };
export type AdminFriend = {
  inviter: AdminUser; friend: AdminUser; created_at: string; expires_at: string;
  spent_kopecks: number; goal_rub: number; reward_bonuses: number;
  status: 'saving' | 'review' | 'settled' | 'expired'; review_required: boolean;
};
export type AdminFriends = { data: AdminFriend[]; program: ProgramSettings };
