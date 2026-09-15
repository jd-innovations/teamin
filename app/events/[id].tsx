import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppText, Avatar, Button, Card, EventKindBadge, Location, ReminderToggle, ResponsePicker, Screen, TextField, Weather } from '@/components';
import { useEvents, type EventResponse, type EventResponseChoice } from '@/lib/events';
import { formatEventDate, formatEventTimeRange } from '@/lib/format';
import { useGroups } from '@/lib/groups';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

export default function EventDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getEvent, getResponses } = useEvents();
  const { getGroup } = useGroups();

  const event = getEvent(id);
  const group = event ? getGroup(event.groupId) : undefined;

  if (!event) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Event' }} />
        <Card>
          <AppText variant="heading">Event not found</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            It may have been removed, or the link is wrong.
          </AppText>
        </Card>
      </Screen>
    );
  }

  const responses = getResponses(event.id);
  const capacityLabel =
    event.capacity !== null ? `${event.goingCount} of ${event.capacity} spots filled` : `${event.goingCount} going`;

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: event.title }} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3], marginBottom: theme.space[1] }}>
        <EventKindBadge kind={event.kind} />
        <AppText variant="label" color="secondary">
          {group?.name ?? 'Group'}
        </AppText>
      </View>
      <AppText variant="title">{event.title}</AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        {formatEventDate(event.startsAt)} · {formatEventTimeRange(event.startsAt, event.endsAt)}
      </AppText>

      <View style={{ gap: theme.space[4], marginBottom: theme.space[7] }}>
        <Location name={event.locationName} address={event.address} latitude={event.latitude} longitude={event.longitude} />
        <Weather latitude={event.latitude} longitude={event.longitude} startsAt={event.startsAt} />
        <ReminderToggle eventId={event.id} title={event.title} startsAt={event.startsAt} />
        {event.notes ? (
          <Card>
            <AppText>{event.notes}</AppText>
          </Card>
        ) : null}
      </View>

      <SectionTitle>Your response</SectionTitle>
      <ResponseForm eventId={event.id} current={event.myResponse} isFull={event.isFull} />

      <SectionTitle style={{ marginTop: theme.space[7] }}>{`Responses · ${capacityLabel}`}</SectionTitle>
      {responses.length === 0 ? (
        <Card>
          <AppText color="secondary">No responses yet.</AppText>
        </Card>
      ) : (
        <Card padded={false}>
          {responses.map((r, i) => (
            <ResponseRow key={r.userId} response={r} showDivider={i < responses.length - 1} />
          ))}
        </Card>
      )}
    </Screen>
  );
}

function ResponseForm({ eventId, current, isFull }: { eventId: string; current: EventResponse | null; isFull: boolean }) {
  const theme = useTheme();
  const { respond } = useEvents();
  const [choice, setChoice] = useState<EventResponseChoice | null>(current?.response ?? null);
  const [guests, setGuests] = useState(String(current?.guestCount ?? 0));
  const [notes, setNotes] = useState(current?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    if (savedAt === null) return;
    const t = setTimeout(() => setSavedAt(null), 2500);
    return () => clearTimeout(t);
  }, [savedAt]);

  const guestCount = Math.max(0, Math.min(20, Number.parseInt(guests, 10) || 0));
  const dirty =
    choice !== (current?.response ?? null) || guestCount !== (current?.guestCount ?? 0) || notes.trim() !== (current?.notes ?? '');

  async function onSave() {
    if (!choice) return;
    setSaving(true);
    setError(undefined);
    try {
      await respond({ eventId, response: choice, guestCount: choice === 'yes' ? guestCount : 0, notes });
      setSavedAt(Date.now());
    } catch {
      setError('Could not save your response. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card style={{ gap: theme.space[4] }}>
      {isFull && !current ? (
        <AppText variant="bodySmall" color="secondary">
          This event is full. A "Going" response will add you to the waitlist.
        </AppText>
      ) : null}
      <ResponsePicker value={choice} onChange={setChoice} disabled={saving} />
      {choice === 'yes' ? (
        <TextField
          label="Guests"
          hint="People coming with you, not counting yourself."
          value={guests}
          onChangeText={setGuests}
          keyboardType="number-pad"
          maxLength={2}
        />
      ) : null}
      {choice ? (
        <TextField label="Note for the organizer" placeholder="Optional" value={notes} onChangeText={setNotes} multiline />
      ) : null}
      {current?.waitlisted ? (
        <AppText variant="bodySmall" color="secondary">
          You are on the waitlist. You will move up if a spot opens.
        </AppText>
      ) : null}
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      <Button
        label={savedAt ? 'Saved' : current ? 'Update response' : 'Send response'}
        onPress={onSave}
        loading={saving}
        disabled={!choice || !dirty}
      />
    </Card>
  );
}

const RESPONSE_LABEL: Record<EventResponseChoice, string> = { yes: 'Going', maybe: 'Maybe', no: 'Not going' };

function ResponseRow({ response, showDivider }: { response: EventResponse; showDivider: boolean }) {
  const theme = useTheme();
  const { user } = useSession();
  const isMe = response.userId === user.id;
  const label = response.waitlisted ? 'Waitlisted' : RESPONSE_LABEL[response.response];
  const guests = response.response === 'yes' && response.guestCount > 0 ? ` +${response.guestCount}` : '';

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        paddingHorizontal: theme.space[5],
        paddingVertical: theme.space[4],
        borderBottomWidth: showDivider ? theme.borderWidth.thin : 0,
        borderBottomColor: theme.color.border.subtle,
      }}
    >
      <Avatar name={response.displayName} size="sm" />
      <View style={{ flex: 1 }}>
        <AppText>
          {response.displayName}
          {isMe ? ' (you)' : ''}
        </AppText>
        {response.notes ? (
          <AppText variant="bodySmall" color="secondary">
            {response.notes}
          </AppText>
        ) : null}
      </View>
      <AppText variant="label" color={response.response === 'yes' && !response.waitlisted ? 'primary' : 'secondary'}>
        {label}
        {guests}
      </AppText>
    </View>
  );
}

function SectionTitle({ children, style }: { children: string; style?: { marginTop?: number } }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3], ...style }}>
      {children.toUpperCase()}
    </AppText>
  );
}
