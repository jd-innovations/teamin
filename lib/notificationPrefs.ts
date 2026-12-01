import { supabase } from '@/lib/supabase';

/**
 * Server-side notification choices in `user_settings` (docs/notifications-design.md). The push on/off switch itself is
 * lib/pushPreference (stored on the device too and synced by settingsSync).
 *   email       - email when push can't reach you
 *   messages    - chat messages
 *   team        - events (new, changed, cancelled), announcements, new members
 *   marketplace - offers, listing status lines, expiry reminders
 *   offers      - "Offers and news" (promotions), off until turned on
 * Safety and account notices ignore all of these.
 */
export interface NotificationPrefs {
  email: boolean;
  messages: boolean;
  team: boolean;
  marketplace: boolean;
  offers: boolean;
}

export type NotificationPrefKey = keyof NotificationPrefs;

const COLUMN: Record<NotificationPrefKey, string> = {
  email: 'email_enabled',
  messages: 'notify_messages',
  team: 'notify_team',
  marketplace: 'notify_marketplace',
  offers: 'marketing_opt_in',
};

export const DEFAULT_PREFS: NotificationPrefs = { email: true, messages: true, team: true, marketplace: true, offers: false };

export async function loadNotificationPrefs(userId: string): Promise<NotificationPrefs> {
  if (!supabase) return DEFAULT_PREFS;
  const { data, error } = await supabase
    .from('user_settings')
    .select('email_enabled, notify_messages, notify_team, notify_marketplace, marketing_opt_in')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  const r = data as Record<string, boolean> | null;
  if (!r) return DEFAULT_PREFS;
  return { email: r.email_enabled, messages: r.notify_messages, team: r.notify_team, marketplace: r.notify_marketplace, offers: r.marketing_opt_in };
}

export async function saveNotificationPref(userId: string, key: NotificationPrefKey, value: boolean): Promise<void> {
  if (!supabase) return;
  const now = new Date().toISOString();
  const row: Record<string, unknown> = { user_id: userId, [COLUMN[key]]: value, updated_at: now };
  // Consent time for promotions (docs/messages-design.md).
  if (key === 'offers') row.marketing_opt_in_at = value ? now : null;
  const { error } = await supabase.from('user_settings').upsert(row, { onConflict: 'user_id' });
  if (error) throw error;
}
