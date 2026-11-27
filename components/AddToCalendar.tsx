import React, { useState } from 'react';
import { View } from 'react-native';

import { addToCalendar, addToCalendarMode, openGoogleCalendar } from '@/lib/addToCalendar';
import { calendarDetails } from '@/lib/calendarEvent';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';

export interface AddToCalendarProps {
  event: { id: string; title: string; kind: string; startsAt: string; endsAt: string | null; locationName: string; address: string; notes: string };
  groupName: string;
}

/**
 * "Add to Calendar" for one event: the system New Event sheet on iOS (builds after 1.0.2), a
 * downloaded .ics file or Google Calendar on web. Hidden where neither is available and after
 * the event has ended.
 */
export function AddToCalendar({ event, groupName }: AddToCalendarProps) {
  const theme = useTheme();
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const details = calendarDetails(event, groupName);
  if (!addToCalendarMode || details.end.getTime() < Date.now()) return null;

  async function add() {
    setError(null);
    try {
      const result = await addToCalendar(details);
      if (result === 'saved') {
        haptics.success();
        setAdded(true);
      }
    } catch {
      setError('Could not open your calendar. Try again.');
    }
  }

  return (
    <Card style={{ gap: theme.space[3] }}>
      <AppText variant="bodyStrong">Add to calendar</AppText>
      <AppText variant="bodySmall" color="secondary">
        Adds this date only. If the time or place changes you'll be notified, but the copy in your calendar won't update. To keep
        everything in sync, use Calendar sync on the Me tab.
      </AppText>
      {addToCalendarMode === 'system' ? (
        <Button label={added ? 'Added to Calendar' : 'Add to Calendar'} icon="calendar-outline" variant="secondary" size="sm" onPress={() => void add()} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
          <Button label="Apple / Outlook (.ics)" icon="download-outline" variant="secondary" size="sm" onPress={() => void add()} />
          <Button label="Google Calendar" icon="logo-google" variant="secondary" size="sm" onPress={() => void openGoogleCalendar(details).catch(() => undefined)} />
        </View>
      )}
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
    </Card>
  );
}
