import { requireOptionalNativeModule } from 'expo';

import { type CalendarDetails } from './calendarEvent';

/**
 * iOS: Apple's own "New Event" sheet, prefilled (expo-calendar createEventInCalendarAsync). On
 * iOS 17+ it needs no calendar permission: the person picks the calendar and taps Add, and TeamIn
 * never reads their calendars. The native module ships in builds after 1.0.2; older builds don't
 * offer the button. Shared helpers come from ./calendarEvent, never ./addToCalendar (that would
 * resolve to this file in the iOS bundle).
 */
const hasCalendarModule = requireOptionalNativeModule('ExpoCalendar') !== null;

export const addToCalendarMode: 'system' | 'file' | null = hasCalendarModule ? 'system' : null;

export type AddResult = 'saved' | 'canceled' | 'done';

export async function addToCalendar(d: CalendarDetails): Promise<AddResult> {
  if (!hasCalendarModule) return 'canceled';
  const Calendar: typeof import('expo-calendar/legacy') = require('expo-calendar/legacy');
  const result = await Calendar.createEventInCalendarAsync({
    title: d.title,
    startDate: d.start,
    endDate: d.end,
    location: d.location,
    notes: d.notes,
    url: d.url,
  });
  return result.action === 'saved' ? 'saved' : result.action === 'canceled' ? 'canceled' : 'done';
}

export async function openGoogleCalendar(_d: CalendarDetails): Promise<void> {
  // Not offered on iOS: the system sheet already adds to Google calendars set up on the phone.
}
