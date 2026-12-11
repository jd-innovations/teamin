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

/** The token this phone registered for the signed-in account, so sign-out can remove it. */
let registeredToken: string | null = null;

export async function registerForPush(): Promise<string | null> {
  if (Platform.OS === 'web' || !supabase) return null;

  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) return null;

  const { status: existing } = await Notifications.getPermissionsAsync();
  const { status } = existing === 'granted' ? { status: existing } : await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return null;

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  // The server moves the token to whoever is signed in now, even if another account on this phone had it.
  const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
  if (error) return null;
  registeredToken = token;
  return token;
}

export async function unregisterPush(token: string): Promise<void> {
  if (!supabase) return;
  await supabase.from('push_tokens').delete().eq('token', token);
  if (registeredToken === token) registeredToken = null;
}

/** Called before signing out, while the session can still delete its own row: stops this phone getting that account's pushes. */
export async function unregisterPushOnSignOut(): Promise<void> {
  if (!registeredToken) return;
  await unregisterPush(registeredToken).catch(() => undefined);
}

/** Route carried in a notification's data, or null. */
export function urlFromNotification(response: Notifications.NotificationResponse): string | null {
  const data = response.notification.request.content.data as { url?: unknown; eventId?: unknown } | undefined;
  if (typeof data?.url === 'string') return data.url;
  if (typeof data?.eventId === 'string') return `/events/${data.eventId}`; // local reminders from Phase 3
  return null;
}
