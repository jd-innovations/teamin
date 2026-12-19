import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { answerByState } from '@/lib/answerBy';
import { ASSUMED_PROMPT } from '@/lib/assumeGoing';
import { useEvents, type EventSummary } from '@/lib/events';
import { formatEventTimeRange } from '@/lib/format';
import { useTheme } from '@/theme';

import { AnswerByChip } from './AnswerByChip';
import { AppText } from './AppText';
import { Card } from './Card';
import { EventKindBadge } from './EventKindBadge';
import { ResponsePicker } from './ResponsePicker';
import { WeatherBadge } from './WeatherBadge';

export interface AgendaEventCardProps {
  event: EventSummary;
  groupName: string;
}

/**
 * Richer event card for the Schedule tab's day agenda: type badge, weather,
 * and a quick RSVP row you can use without opening the event. Setting a
 * guest count or a note for the organizer still happens on the event detail
 * screen; this is deliberately just the fast path.
 */
export function AgendaEventCard({ event, groupName }: AgendaEventCardProps) {
  const theme = useTheme();
  const { respond } = useEvents();
  const [busy, setBusy] = useState(false);
  const due = event.assumeGoing ? ({ kind: 'none' } as const) : answerByState(event.startsAt, event.answerDays);
  const [error, setError] = useState(false);

  async function onRespond(response: 'yes' | 'no' | 'maybe') {
    setBusy(true);
    setError(false);
    try {
      await respond({ eventId: event.id, response, guestCount: 0, notes: '' });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: theme.space[4] }}>
      <Link href={{ pathname: '/events/[id]', params: { id: event.id } }} asChild>
        <Pressable accessibilityRole="button" accessibilityLabel={`${event.title}, ${groupName}, ${formatEventTimeRange(event.startsAt, event.endsAt)}`}>
          {({ pressed }) => (
            <View style={{ opacity: pressed ? theme.opacity.pressed : 1, gap: theme.space[3] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
                <EventKindBadge kind={event.kind} />
                <AppText variant="bodySmall" color="secondary" style={{ flex: 1 }} numberOfLines={2}>
                  {groupName}
                </AppText>
                <WeatherBadge latitude={event.latitude} longitude={event.longitude} startsAt={event.startsAt} />
              </View>
              <AppText variant="subheading">{event.title}</AppText>
              {/* Time and place may wrap to a second line rather than cut the place name off; the icon stays on the first line. */}
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[2] }}>
                <Ionicons name="calendar-outline" size={theme.space[5]} color={theme.color.icon.secondary} />
                <AppText variant="bodySmall" color="secondary" numberOfLines={2} style={{ flex: 1 }}>
                  {formatEventTimeRange(event.startsAt, event.endsAt)} · {event.locationName}
                </AppText>
              </View>
            </View>
          )}
        </Pressable>
      </Link>

      {event.myAssumed ? (
        <AppText variant="caption" color="secondary">
          {ASSUMED_PROMPT}
        </AppText>
      ) : null}
      {event.myResponse === null && due.kind !== 'none' ? (
        <View style={{ alignItems: 'flex-start' }}>
          <AnswerByChip text={due.text} />
        </View>
      ) : null}
      {event.isFull && event.myResponse === null ? (
        <AppText variant="caption" color="tertiary">
          Full — Going joins the waitlist.
        </AppText>
      ) : null}
      <ResponsePicker value={event.myResponse?.response ?? null} onChange={(v) => void onRespond(v)} disabled={busy} />
      {error ? (
        <AppText variant="caption">Could not update your response. Try again.</AppText>
      ) : null}
    </Card>
  );
}
