import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * The number on the iPhone app icon: unread chat messages, the same count as the Messages button
 * (docs/notifications-design.md). Pushes set it while the app is closed; the app corrects it whenever the
 * count changes. Elsewhere this does nothing.
 */
export function setAppBadge(count: number): void {
  if (Platform.OS !== 'ios') return;
  Notifications.setBadgeCountAsync(Math.max(0, count)).catch(() => undefined);
}
