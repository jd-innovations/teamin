import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import type { EventSummary } from '@/lib/events';
import { formatEventTimeRange } from '@/lib/format';
import { goingText } from '@/lib/assumeGoing';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface EventCardProps {
  event: EventSummary;
  groupName: string;
}

const RESPONSE_LABEL: Record<NonNullable<EventSummary['myResponse']>['response'], string> = {
  yes: 'Going',
  no: 'Not going',
  maybe: 'Maybe',
};

/** Row card for the schedule list. Tapping opens the event detail. */
export function EventCard({ event, groupName }: EventCardProps) {
  const theme = useTheme();
  const mine = event.myResponse;
  const status = mine ? (mine.waitlisted ? 'Waitlisted' : RESPONSE_LABEL[mine.response]) : event.myAssumed ? 'Going (assumed)' : null;
  const capacityLabel = goingText(event.goingCount, event.assumedCount, event.capacity, 'short');

  return (
    <Link href={{ pathname: '/events/[id]', params: { id: event.id } }} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={`${event.title}, ${groupName}, ${formatEventTimeRange(event.startsAt, event.endsAt)}`}>
        {({ pressed }) => (
          <Card style={{ opacity: pressed ? theme.opacity.pressed : 1, flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
            <View style={{ flex: 1, gap: theme.space[1] }}>
              <AppText variant="label" color="secondary">
                {formatEventTimeRange(event.startsAt, event.endsAt)}
              </AppText>
              <AppText variant="subheading">{event.title}</AppText>
              <AppText variant="bodySmall" color="secondary">
                {groupName} · {event.locationName}
              </AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3], marginTop: theme.space[1] }}>
                <AppText variant="caption" color="tertiary">
                  {capacityLabel}
                  {event.isFull ? ' · Full' : ''}
                </AppText>
                {status ? (
                  <View
                    style={{
                      paddingHorizontal: theme.space[3],
                      paddingVertical: theme.space[1],
                      borderRadius: theme.radius.full,
                      backgroundColor: theme.color.surface.inverse,
                    }}
                  >
                    <AppText variant="caption" color="inverse">
                      {status}
                    </AppText>
                  </View>
                ) : null}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={theme.space[6]} color={theme.color.icon.secondary} />
          </Card>
        )}
      </Pressable>
    </Link>
  );
}
