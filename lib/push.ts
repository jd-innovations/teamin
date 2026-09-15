import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

/**
 * Push registration (iOS at launch). Obtains an Expo push token, stores it in
 * push_tokens for the current user, and returns the URL a tapped notification
 * should open. Web push is deferred per the PRD, so on web this is a no-op.
 *
 * Requires an EAS project id (app.json → extra.eas.projectId) which exists
 * once `eas init` has run; without it registration is skipped silently.
 */

export async function registerForPush(userId: string): Promise<string | null> {
  if (Platform.OS === 'web' || !supabase) return null;

  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) return null;

  const { status: existing } = await Notifications.getPermissionsAsync();
  const { status } = existing === 'granted' ? { status: existing } : await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return null;

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase
    .from('push_tokens')
    .upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() }, { onConflict: 'token' });
  if (error) return null;
  return token;
}

export async function unregisterPush(token: string): Promise<void> {
  if (!supabase) return;
  await supabase.from('push_tokens').delete().eq('token', token);
}

/** Route carried in a notification's data, or null. */
export function urlFromNotification(response: Notifications.NotificationResponse): string | null {
  const data = response.notification.request.content.data as { url?: unknown; eventId?: unknown } | undefined;
  if (typeof data?.url === 'string') return data.url;
  if (typeof data?.eventId === 'string') return `/events/${data.eventId}`; // local reminders from Phase 3
  return null;
}
