import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { setAppBadge } from '@/lib/appBadge';
import { useMessages } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { onUserEvent } from '@/lib/userEvents';

/**
 * Activity (docs/activity-design.md): the notices TeamIn sent you, other than chat messages, kept 90 days. The notify
 * function writes them; the app only reads its own rows and marks them read. Without Supabase (demo builds) a few
 * sample rows stand in.
 */
export type ActivityKind = 'team' | 'marketplace' | 'account' | 'news';

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  event: string;
  title: string;
  body: string;
  url: string | null;
  createdAt: string;
  readAt: string | null;
}

const PAGE = 40;

interface ActivityRepository {
  unreadCount(): Promise<number>;
  list(before: string | null): Promise<ActivityItem[]>;
  markRead(before: string): Promise<void>;
}

interface Row {
  id: string;
  kind: ActivityKind;
  event: string;
  title: string;
  body: string;
  url: string | null;
  created_at: string;
  read_at: string | null;
}

const toItem = (r: Row): ActivityItem => ({
  id: r.id,
  kind: r.kind,
  event: r.event,
  title: r.title,
  body: r.body,
  url: r.url,
  createdAt: r.created_at,
  readAt: r.read_at,
});

function supabaseRepository(): ActivityRepository {
  const client = supabase!;
  return {
    async unreadCount() {
      const { count, error } = await client.from('activity').select('id', { count: 'exact', head: true }).is('read_at', null);
      if (error) throw error;
      return count ?? 0;
    },
    async list(before) {
      let q = client.from('activity').select('id, kind, event, title, body, url, created_at, read_at').order('created_at', { ascending: false }).limit(PAGE);
      if (before) q = q.lt('created_at', before);
      const { data, error } = await q;
      if (error) throw error;
      return ((data as Row[] | null) ?? []).map(toItem);
    },
    async markRead(before) {
      const { error } = await client.rpc('mark_activity_read', { p_before: before });
      if (error) throw error;
    },
  };
}

function mockRepository(): ActivityRepository {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  let items: ActivityItem[] = [
    { id: 'a1', kind: 'team', event: 'event_cancelled', title: 'Cancelled: Tuesday practice', body: 'Tigers U12 · was Thu, Dec 3, 6:00 PM CST.', url: '/groups', createdAt: ago(25), readAt: null },
    { id: 'a2', kind: 'team', event: 'announcement', title: 'Announcement · Tigers U12', body: 'Coach Rivera: Bring both jerseys Saturday. Pictures start at 8:30 before warm-ups.', url: '/groups', createdAt: ago(180), readAt: null },
    { id: 'a3', kind: 'marketplace', event: 'listing_expiring', title: 'Still selling?', body: 'Youth soccer cleats, size 4 expires in 7 days. Renew it or mark it sold.', url: '/listings/mine', createdAt: ago(60 * 26), readAt: ago(60 * 20) },
    { id: 'a4', kind: 'account', event: 'report_resolved', title: 'Thanks for your report', body: 'We reviewed it and took action.', url: '/settings/privacy', createdAt: ago(60 * 24 * 3), readAt: ago(60 * 24 * 2) },
  ];
  return {
    async unreadCount() {
      return items.filter((i) => !i.readAt).length;
    },
    async list(before) {
      return items.filter((i) => !before || i.createdAt < before).slice(0, PAGE);
    },
    async markRead(before) {
      const now = new Date().toISOString();
      items = items.map((i) => (!i.readAt && i.createdAt <= before ? { ...i, readAt: now } : i));
    },
  };
}

const repository: ActivityRepository = supabase ? supabaseRepository() : mockRepository();

interface ActivityContextValue {
  /** Unread activity, for the bell. */
  unread: number;
  refreshUnread: () => Promise<void>;
  list: (before: string | null) => Promise<ActivityItem[]>;
  /** Marks everything up to this time as read (the newest row the screen showed). */
  markRead: (before: string) => Promise<void>;
}

const ActivityContext = createContext<ActivityContextValue | null>(null);

export function ActivityProvider({ children }: { children: React.ReactNode }) {
  const { user, isSignedIn } = useSession();
  const { unreadTotal } = useMessages();
  const [unread, setUnread] = useState(0);
  const active = isSignedIn && !!user.id;

  const refreshUnread = useCallback(async () => {
    if (!active) {
      setUnread(0);
      return;
    }
    try {
      setUnread(await repository.unreadCount());
    } catch {
      // Keep the last count; the next refresh tries again.
    }
  }, [active]);

  // On sign-in, on return to the app, and whenever the server says a new row arrived.
  useEffect(() => {
    void refreshUnread();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshUnread();
    });
    const off = onUserEvent('activity', () => void refreshUnread());
    return () => {
      sub.remove();
      off();
    };
  }, [refreshUnread]);

  // The app icon number: unread messages plus unread activity, the same total the server puts on pushes. Also set on
  // every return to the app, since a push may have changed the icon while these counts stayed the same.
  const badge = unreadTotal + unread;
  useEffect(() => {
    setAppBadge(badge);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setAppBadge(badge);
    });
    return () => sub.remove();
  }, [badge]);

  const markRead = useCallback(
    async (before: string) => {
      await repository.markRead(before);
      await refreshUnread();
    },
    [refreshUnread],
  );

  const value = useMemo<ActivityContextValue>(() => ({ unread, refreshUnread, list: repository.list, markRead }), [unread, refreshUnread, markRead]);
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}

export function useActivity(): ActivityContextValue {
  const ctx = useContext(ActivityContext);
  if (!ctx) throw new Error('useActivity must be used within ActivityProvider');
  return ctx;
}
