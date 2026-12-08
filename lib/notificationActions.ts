import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { EventResponseChoice } from '@/lib/mock/events';

/**
 * Answer buttons on event pushes (flow plan Batch E). The notify function sets `categoryId: 'event_answer'` on new-event
 * and reminder pushes; iOS shows Going and Can't go under them. Both open the app, which saves the answer and shows the
 * event. Answering without opening the app needs a background task in a later native build.
 */
export const ANSWER_CATEGORY = 'event_answer';

const ACTIONS: Record<string, EventResponseChoice> = { going: 'yes', not_going: 'no' };

/** Registers the category once per launch. Safe to call on builds or platforms without it. */
export async function registerAnswerCategory(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  try {
    await Notifications.setNotificationCategoryAsync(ANSWER_CATEGORY, [
      { identifier: 'going', buttonTitle: 'Going', options: { opensAppToForeground: true } },
      { identifier: 'not_going', buttonTitle: 'Can’t go', options: { opensAppToForeground: true } },
    ]);
  } catch {
    // Older native module: pushes simply show without buttons.
  }
}

const EVENT_PATH = /^\/events\/([0-9a-f-]{36})$/i;

/** The answer a button tap stands for, or null for a plain tap or another kind of notification. */
export function answerFromAction(actionIdentifier: string, url: string | null): { eventId: string; response: EventResponseChoice } | null {
  const response = ACTIONS[actionIdentifier];
  const match = url ? EVENT_PATH.exec(url) : null;
  if (!response || !match) return null;
  return { eventId: match[1], response };
}
