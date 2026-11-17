import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useSession, type SessionUser } from '@/lib/session';
import { supabase } from '@/lib/supabase';

/**
 * Safety data layer: blocking users and reporting listings or users.
 * (Message reports stay in lib/messages next to the rest of the chat code.)
 *
 * Blocking is enforced by the database: views hide a blocked person's
 * messages, listings and direct conversations, and direct messages between
 * the two are refused. The blocked ids here let the app drop live relay
 * messages and refetch feeds right after a change.
 */

export interface BlockedUser {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

interface SafetyRepository {
  loadBlocked(user: SessionUser): Promise<BlockedUser[]>;
  block(target: BlockedUser, user: SessionUser): Promise<void>;
  unblock(targetId: string, user: SessionUser): Promise<void>;
  reportUser(targetId: string, reason: string, user: SessionUser): Promise<void>;
  reportListing(listingId: string, reason: string, user: SessionUser): Promise<void>;
}

function createMockRepository(): SafetyRepository {
  let blocked: BlockedUser[] = [];
  return {
    async loadBlocked() {
      return [...blocked];
    },
    async block(target) {
      if (!blocked.some((b) => b.id === target.id)) blocked = [...blocked, target];
    },
    async unblock(targetId) {
      blocked = blocked.filter((b) => b.id !== targetId);
    },
    async reportUser() {
      // Mock: nothing to store.
    },
    async reportListing() {
      // Mock: nothing to store.
    },
  };
}

interface BlockRow {
  blocked_id: string;
  display_name: string;
  avatar_url: string | null;
}

/** Duplicate reports (unique violation) count as success: the report is already filed. */
const ignoreDuplicate = (error: { code?: string } | null) => {
  if (error && error.code !== '23505') throw error;
};

function createSupabaseRepository(client: NonNullable<typeof supabase>): SafetyRepository {
  return {
    async loadBlocked() {
      const { data, error } = await client.from('my_blocks').select('blocked_id, display_name, avatar_url').order('created_at', { ascending: false });
      if (error) throw error;
      return (data as BlockRow[]).map((r) => ({ id: r.blocked_id, displayName: r.display_name, avatarUrl: r.avatar_url }));
    },
    async block(target, user) {
      ignoreDuplicate((await client.from('user_blocks').insert({ blocker_id: user.id, blocked_id: target.id })).error);
    },
    async unblock(targetId, user) {
      const { error } = await client.from('user_blocks').delete().match({ blocker_id: user.id, blocked_id: targetId });
      if (error) throw error;
    },
    async reportUser(targetId, reason, user) {
      ignoreDuplicate(
        (await client.from('content_reports').insert({ reporter_id: user.id, target_type: 'user', reported_user_id: targetId, reason })).error,
      );
    },
    async reportListing(listingId, reason, user) {
      // The database fills in the seller from the listing.
      ignoreDuplicate((await client.from('content_reports').insert({ reporter_id: user.id, target_type: 'listing', listing_id: listingId, reason })).error);
    },
  };
}

const repository: SafetyRepository = supabase ? createSupabaseRepository(supabase) : createMockRepository();

interface SafetyContextValue {
  blocked: BlockedUser[];
  blockedIds: Set<string>;
  block: (target: BlockedUser) => Promise<void>;
  unblock: (targetId: string) => Promise<void>;
  reportUser: (targetId: string, reason: string) => Promise<void>;
  reportListing: (listingId: string, reason: string) => Promise<void>;
}

const SafetyContext = createContext<SafetyContextValue | null>(null);

export function SafetyProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);

  useEffect(() => {
    if (!user.id) {
      setBlocked([]);
      return;
    }
    repository.loadBlocked(user).then(setBlocked).catch(() => undefined);
  }, [user]);

  const block = useCallback(
    async (target: BlockedUser) => {
      await repository.block(target, user);
      setBlocked((prev) => (prev.some((b) => b.id === target.id) ? prev : [target, ...prev]));
    },
    [user],
  );

  const unblock = useCallback(
    async (targetId: string) => {
      await repository.unblock(targetId, user);
      setBlocked((prev) => prev.filter((b) => b.id !== targetId));
    },
    [user],
  );

  const reportUser = useCallback((targetId: string, reason: string) => repository.reportUser(targetId, reason, user), [user]);
  const reportListing = useCallback((listingId: string, reason: string) => repository.reportListing(listingId, reason, user), [user]);

  const blockedIds = useMemo(() => new Set(blocked.map((b) => b.id)), [blocked]);

  const value = useMemo<SafetyContextValue>(
    () => ({ blocked, blockedIds, block, unblock, reportUser, reportListing }),
    [blocked, blockedIds, block, unblock, reportUser, reportListing],
  );

  return <SafetyContext.Provider value={value}>{children}</SafetyContext.Provider>;
}

export function useSafety(): SafetyContextValue {
  const ctx = useContext(SafetyContext);
  if (!ctx) throw new Error('useSafety must be used within SafetyProvider');
  return ctx;
}
