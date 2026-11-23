import { useLocalSearchParams } from 'expo-router';
import React from 'react';

import { EventEditor } from '@/components/EventEditor';

/** New event (one-off or repeating) for groups the user manages. */
export default function CreateEventScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  return <EventEditor mode="create" presetGroupId={groupId} />;
}
