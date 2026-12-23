export interface SavingsBalance {
  amount_rub: number;
  pending_amount_rub?: number;
  available_kopecks?: number;
  pending_kopecks?: number;
  available_bonuses?: number;
  pending_bonuses?: number;
  referral?: {
    state: 'discount_pending' | 'discount_used';
    spent_rub: number;
    goal_rub?: number;
    reward_bonuses?: number;
    friend_percent?: number;
  };
  program?: import('./admin-data').ProgramSettings;
  history?: Array<{
    id: string;
    title: string;
    amount_rub: number;
    amount_kopecks?: number;
    amount_bonuses?: number;
    occurred_at: string;
    pending?: boolean;
  }>;
}

export interface ReferralSummary {
  code: string;
  saving_friends: number;
  received_bonuses: number;
  cashback_percent: number;
  friend_percent: number;
  reward_bonuses: number;
  goal_rub: number;
}
