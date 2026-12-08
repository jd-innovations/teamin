import { Ionicons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { answerByState } from '@/lib/answerBy';
import { ASSUMED_PROMPT, goingText } from '@/lib/assumeGoing';
import { useEvents, type EventResponseChoice, type EventSummary } from '@/lib/events';
import { formatEventTimeRange } from '@/lib/format';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';
import { AnswerByChip } from './AnswerByChip';
import { ResponsePicker } from './ResponsePicker';

export interface NextUpCardProps {
  event: EventSummary;
  groupName: string;
}

/**
 * Home "Next up": the event card plus the one-tap answer (docs/flow-improvements-plan.md, change 3). A tap saves right
 * away, like the Schedule card; guests and a note are on the event screen ("Add guests or a note").
 */
export function NextUpCard({ event, groupName }: NextUpCardProps) {
  const theme = useTheme();
  const router = useRouter();
  const { respond } = useEvents();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const mine = event.myResponse;
  const capacityLabel = goingText(event.goingCount, event.assumedCount, event.capacity, 'short');

  async function onRespond(response: EventResponseChoice) {
    setBusy(true);
    setError(false);
    try {
      // Keep guests and a note someone already added on the event screen.
      await respond({ eventId: event.id, response, guestCount: mine?.guestCount ?? 0, notes: mine?.notes ?? '' });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const prompt = mine
    ? mine.waitlisted
      ? 'You’re on the waitlist.'
      : 'Saved. Change it any time.'
    : event.myAssumed
      ? ASSUMED_PROMPT
      : 'Are you going?';
  // "Answer by" only matters until you've answered (Batch B), and not when everyone counts as going (Batch C).
  const due = mine || event.assumeGoing ? ({ kind: 'none' } as const) : answerByState(event.startsAt, event.answerDays);

  return (
    <Card style={{ gap: theme.space[4] }}>
      <Link href={{ pathname: '/events/[id]', params: { id: event.id } }} asChild>
        <Pressable accessibilityRole="button" accessibilityLabel={`${event.title}, ${groupName}, ${formatEventTimeRange(event.startsAt, event.endsAt)}`}>
          {({ pressed }) => (
            <View style={{ opacity: pressed ? theme.opacity.pressed : 1, flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
              <View style={{ flex: 1, gap: theme.space[1] }}>
                <AppText variant="label" color="secondary">
                  {formatEventTimeRange(event.startsAt, event.endsAt)}
                </AppText>
                <AppText variant="subheading">{event.title}</AppText>
                <AppText variant="bodySmall" color="secondary">
                  {groupName} · {event.locationName}
                </AppText>
                <AppText variant="caption" color="tertiary" style={{ marginTop: theme.space[1] }}>
                  {capacityLabel}
                  {event.isFull ? ' · Full' : ''}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={theme.space[6]} color={theme.color.icon.secondary} />
            </View>
          )}
        </Pressable>
      </Link>

      <View style={{ borderTopWidth: theme.borderWidth.thin, borderTopColor: theme.color.border.subtle, paddingTop: theme.space[4], gap: theme.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space[3] }}>
          <AppText variant="bodyStrong" style={{ flexShrink: 1 }}>
            {prompt}
          </AppText>
          {due.kind !== 'none' ? <AnswerByChip text={due.text} /> : null}
        </View>
        {due.kind === 'passed' ? (
          <AppText variant="caption" color="secondary">
            The answer-by time has passed. You can still answer; your organizer will see it came in late.
          </AppText>
        ) : null}
        {event.isFull && !mine ? (
          <AppText variant="caption" color="tertiary">
            Full — Going joins the waitlist.
          </AppText>
        ) : null}
        <ResponsePicker value={mine?.response ?? null} onChange={(v) => void onRespond(v)} disabled={busy} />
        {error ? <AppText variant="caption">Could not update your response. Try again.</AppText> : null}
        {mine ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
            style={({ pressed }) => ({
              minHeight: theme.layout.minTouchTarget,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              opacity: pressed ? theme.opacity.pressed : 1,
            })}
          >
            <AppText>Add guests or a note</AppText>
            <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}
