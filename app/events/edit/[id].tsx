import { Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';

import { AppText, Card, Screen } from '@/components';
import { EventEditor } from '@/components/EventEditor';
import { useEvents } from '@/lib/events';
import { useGroups } from '@/lib/groups';
import { canManage } from '@/lib/teamTools';
import { useTheme } from '@/theme';

/** Edit an event. Admins and co-managers only (the server checks again). */
export default function EditEventScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getEvent } = useEvents();
  const { getGroup } = useGroups();
  const event = getEvent(id);
  const allowed = event ? canManage(getGroup(event.groupId)?.myRole) : false;

  if (!event || !allowed) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Edit event' }} />
        <Card>
          <AppText variant="heading">{event ? "You can't edit this event" : 'Event not found'}</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            {event ? 'Only group admins and co-managers can edit events.' : 'It may have been removed.'}
          </AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Edit event' }} />
      <EventEditor mode="edit" event={event} />
    </>
  );
}
