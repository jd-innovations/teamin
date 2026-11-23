import { useEffect } from 'react';

import { useEvents } from '@/lib/events';
import { reminders } from '@/lib/reminders';

/**
 * Keeps this device's event reminders in step with the schedule: when a manager moves an event,
 * the local reminder moves with it; when an event is deleted (or no longer loaded because it's
 * long past), its reminder is cancelled. Mounted once, in the root layout.
 */
export function useReminderSync(): void {
  const { isLoading, error, getEvent, events } = useEvents();

  useEffect(() => {
    // Only trust "missing" once a load has succeeded.
    if (isLoading || error) return;
    void reminders.sync((id) => getEvent(id) ?? null);
  }, [isLoading, error, getEvent, events]);
}
