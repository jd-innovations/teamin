import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { MOCK_PROMO_CODES, MOCK_WALLET_ENTRIES, type RedeemFailure, type WalletEntry } from '@/lib/mock/wallet';
import { useSession, type SessionUser } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export type { WalletEntry, RedeemFailure };

/** Wallet data layer: redeem admin-issued codes and list what this user has redeemed. */

export type RedeemResult = { ok: true; entry: WalletEntry } | { ok: false; reason: RedeemFailure };

interface WalletRepository {
  loadEntries(user: SessionUser): Promise<WalletEntry[]>;
  redeem(code: string, user: SessionUser): Promise<RedeemResult>;
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function createMockRepository(): WalletRepository {
  let entries = [...MOCK_WALLET_ENTRIES];
  return {
    async loadEntries() {
      return [...entries].sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt));
    },
    async redeem(raw) {
      const code = normalizePromoCode(raw);
      const promo = MOCK_PROMO_CODES.find((c) => c.code === code);
      if (!promo) return { ok: false, reason: 'not_found' };
      if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) return { ok: false, reason: 'expired' };
      if (entries.some((e) => e.code === code)) return { ok: false, reason: 'already_redeemed' };
      const entry: WalletEntry = { ...promo, redemptionId: `r-${Date.now().toString(36)}`, redeemedAt: new Date().toISOString() };
      entries = [entry, ...entries];
      return { ok: true, entry };
    },
  };
}

interface EntryRow {
  redemption_id: string;
  code: string;
  title: string;
  description: string;
  discount_text: string;
  partner_name: string;
  redeemed_at: string;
  expires_at: string | null;
}

const toEntry = (r: EntryRow): WalletEntry => ({
  redemptionId: r.redemption_id,
  code: r.code,
  title: r.title,
  description: r.description,
  discountText: r.discount_text,
  partnerName: r.partner_name,
  redeemedAt: r.redeemed_at,
  expiresAt: r.expires_at,
});

const FAILURE_BY_CODE: Record<string, RedeemFailure> = {
  P0002: 'not_found',
  P0003: 'not_started',
  P0004: 'expired',
  P0005: 'already_redeemed',
  P0006: 'exhausted',
};

function createSupabaseRepository(client: NonNullable<typeof supabase>): WalletRepository {
  return {
    async loadEntries() {
      const { data, error } = await client.from('wallet_entries').select('*').order('redeemed_at', { ascending: false });
      if (error) throw error;
      return (data as EntryRow[]).map(toEntry);
    },
    async redeem(raw) {
      const { data, error } = await client.rpc('redeem_promo_code', { p_code: normalizePromoCode(raw) });
      if (error) {
        const reason = FAILURE_BY_CODE[error.code ?? ''];
        if (reason) return { ok: false, reason };
        throw error;
      }
      const row = (data as (Omit<EntryRow, 'expires_at'> & { expires_at?: string | null })[])[0];
      if (!row) return { ok: false, reason: 'not_found' };
      return { ok: true, entry: toEntry({ ...row, expires_at: row.expires_at ?? null }) };
    },
  };
}

const repository: WalletRepository = supabase ? createSupabaseRepository(supabase) : createMockRepository();

interface WalletContextValue {
  entries: WalletEntry[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  redeem: (code: string) => Promise<RedeemResult>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const [entries, setEntries] = useState<WalletEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      setEntries(await repository.loadEntries(user));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your wallet.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const redeem = useCallback(
    async (code: string) => {
      const result = await repository.redeem(code, user);
      if (result.ok) setEntries((prev) => [result.entry, ...prev]);
      return result;
    },
    [user],
  );

  const value = useMemo<WalletContextValue>(() => ({ entries, isLoading, error, refresh, redeem }), [entries, isLoading, error, refresh, redeem]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used within WalletProvider');
  return ctx;
}
