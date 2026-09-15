/** Wallet domain types, shaped to the Supabase wallet_entries view and redeem RPC. */

export interface WalletEntry {
  redemptionId: string;
  code: string;
  title: string;
  description: string;
  discountText: string;
  partnerName: string;
  redeemedAt: string;
  expiresAt: string | null;
}

export type RedeemFailure = 'not_found' | 'not_started' | 'expired' | 'already_redeemed' | 'exhausted';

/** Codes the mock store knows about. Mirrors the dev codes in the wallet migration. */
export const MOCK_PROMO_CODES: Omit<WalletEntry, 'redemptionId' | 'redeemedAt'>[] = [
  { code: 'WELCOME10', title: 'Welcome discount', description: '10% off your first order at partner stores.', discountText: '10% off', partnerName: 'Team Joined', expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString() },
  { code: 'CLEATS5', title: 'Cleat credit', description: '$5 credit toward any cleats.', discountText: '$5 credit', partnerName: 'Riverside Sports', expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString() },
  { code: 'EXPIRED1', title: 'Old promotion', description: 'For testing the expired path.', discountText: '15% off', partnerName: 'Test', expiresAt: new Date(Date.now() - 86_400_000).toISOString() },
];

export const MOCK_WALLET_ENTRIES: WalletEntry[] = [];
