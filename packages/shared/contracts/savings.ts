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
  };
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
