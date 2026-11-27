import { Linking, Platform } from 'react-native';

import { googleCalendarUrl, icsFileName, singleEventIcs, type CalendarDetails } from './calendarEvent';

/**
 * Add one event to the person's calendar. Web: download a one-event .ics file (Apple Calendar,
 * Outlook, and iPhone Safari open it) or open Google Calendar prefilled. iOS uses the system
 * "New Event" sheet instead (addToCalendar.ios.ts). Other platforms: not offered.
 */
export const addToCalendarMode: 'system' | 'file' | null = Platform.OS === 'web' ? 'file' : null;

export type AddResult = 'saved' | 'canceled' | 'done';

export async function addToCalendar(d: CalendarDetails): Promise<AddResult> {
  if (typeof document === 'undefined') return 'canceled';
  const blob = new Blob([singleEventIcs(d)], { type: 'text/calendar;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = icsFileName(d.title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return 'done';
}

export async function openGoogleCalendar(d: CalendarDetails): Promise<void> {
  await Linking.openURL(googleCalendarUrl(d));
}
