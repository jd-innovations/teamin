/** Wallet domain types, shaped to the my_wallet() RPC and the redeem RPC. */

export interface WalletEntry {
  redemptionId: string;
  code: string;
  title: string;
  description: string;
  discountText: string;
  partnerName: string;
  redeemedAt: string;
  expiresAt: string | null;
  /** The partner's own code to type at checkout, if it differs from `code`. */
  checkoutCode: string | null;
  /** Set when the code has a partner shop link: the Shop button opens /go/<shopId>. */
  shopId: string | null;
}

export type RedeemFailure = 'not_found' | 'not_started' | 'expired' | 'already_redeemed' | 'exhausted';

/** Codes the mock store knows about. Mirrors the dev codes in the wallet migration. */
export const MOCK_PROMO_CODES: Omit<WalletEntry, 'redemptionId' | 'redeemedAt'>[] = [
  { code: 'WELCOME10', title: 'Welcome discount', description: '10% off your first order at partner stores.', discountText: '10% off', partnerName: 'TeamIn', expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(), checkoutCode: null, shopId: null },
  { code: 'CLEATS5', title: 'Cleat credit', description: '$5 credit toward any cleats.', discountText: '$5 credit', partnerName: 'Riverside Sports', expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), checkoutCode: 'TEAMIN-CLEATS5', shopId: '50000000-0000-4000-8000-000000000002' },
  { code: 'EXPIRED1', title: 'Old promotion', description: 'For testing the expired path.', discountText: '15% off', partnerName: 'Test', expiresAt: new Date(Date.now() - 86_400_000).toISOString(), checkoutCode: null, shopId: null },
];

export const MOCK_WALLET_ENTRIES: WalletEntry[] = [];
