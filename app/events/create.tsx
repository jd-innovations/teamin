import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { AppText, Button, Card, ChipGrid, LocationPicker, OptionList, resolveLocation, Screen, TextField, type PickedLocation } from '@/components';
import { useEvents, type EventKind } from '@/lib/events';
import { formatEventDate, parseLocalDateTime, toDateKey } from '@/lib/format';
import { useGroups } from '@/lib/groups';
import { WEEKDAY_SHORT, weeklyErrorText, weeklyOccurrences, type Weekday } from '@/lib/recurrence';
import { canManage } from '@/lib/teamTools';
import { useTheme } from '@/theme';

const WEEKDAY_OPTIONS = WEEKDAY_SHORT.map((label, i) => ({ value: String(i), label }));

/** yyyy-mm-dd plus n days, in local time. */
function addDays(dateKey: string, n: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return toDateKey(new Date(y, m - 1, d + n).toISOString());
}

function weekdayOf(dateKey: string): Weekday | null {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d).getDay() as Weekday;
}

/**
 * Event creation for group admins and co-managers, one-off or repeating weekly. Date and time are plain text fields for now
 * (yyyy-mm-dd / hh:mm) so the form works identically on iOS and web; a native
 * picker can replace them without changing the data flow. The map position
 * comes from looking up the address (or the place name when there is none).
 */
export default function CreateEventScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { groupId: presetGroupId } = useLocalSearchParams<{ groupId?: string }>();
  const { myGroups } = useGroups();
  const { createEvent } = useEvents();

  const adminGroups = useMemo(() => myGroups.filter((g) => canManage(g.myRole)), [myGroups]);
  const [groupId, setGroupId] = useState<string>(presetGroupId ?? '');

  // Groups load asynchronously; default to the first admin group once available.
  useEffect(() => {
    if (!groupId && adminGroups[0]) setGroupId(adminGroups[0].id);
  }, [groupId, adminGroups]);
  const [kind, setKind] = useState<EventKind>('practice');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(toDateKey(new Date(Date.now() + 86_400_000).toISOString()));
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('');
  const [locationName, setLocationName] = useState('');
  const [address, setAddress] = useState('');
  const [picked, setPicked] = useState<PickedLocation | null>(null);
  const [mapRemoved, setMapRemoved] = useState(false);
  const [capacity, setCapacity] = useState('');
  const [notes, setNotes] = useState('');
  const [repeats, setRepeats] = useState<'none' | 'weekly'>('none');
  const [weekdays, setWeekdays] = useState<string[]>([]);
  const [untilDate, setUntilDate] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>();

  const startsAt = parseLocalDateTime(date, startTime);
  const endsAt = endTime.trim() ? parseLocalDateTime(date, endTime) : null;
  const placeQuery = address.trim() || locationName.trim();
  const cap = capacity.trim() ? Number.parseInt(capacity, 10) : null;

  const series =
    repeats === 'weekly'
      ? weeklyOccurrences({
          startDate: date,
          untilDate,
          startTime,
          endTime,
          weekdays: weekdays.map((d) => Number(d) as Weekday),
        })
      : null;

  function chooseRepeats(next: 'none' | 'weekly') {
    setRepeats(next);
    if (next === 'weekly') {
      // Start from the event's own weekday, running eight weeks.
      const day = weekdayOf(date.trim());
      if (weekdays.length === 0 && day !== null) setWeekdays([String(day)]);
      if (!untilDate) setUntilDate(addDays(date.trim(), 7 * 8));
    }
  }

  const errors = {
    repeat: series && !series.ok ? weeklyErrorText(series.reason) : undefined,
    group: !groupId ? 'Pick a group.' : undefined,
    title: title.trim().length < 2 ? 'Give the event a title.' : undefined,
    date: !/^\d{4}-\d{2}-\d{2}$/.test(date.trim()) ? 'Use yyyy-mm-dd.' : undefined,
    startTime: !startsAt ? 'Use hh:mm, 24-hour.' : undefined,
    endTime: endTime.trim() && (!endsAt || endsAt <= (startsAt ?? '')) ? 'End must be after start.' : undefined,
    location: locationName.trim().length === 0 ? 'Where is it?' : undefined,
    capacity: capacity.trim() && (cap === null || Number.isNaN(cap) || cap < 1) ? 'Capacity must be a whole number.' : undefined,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const show = (key: keyof typeof errors) => (submitted ? errors[key] : undefined);

  async function onSubmit() {
    setSubmitted(true);
    if (hasErrors || !startsAt) return;
    setSaving(true);
    setSubmitError(undefined);
    try {
      const coords = await resolveLocation(placeQuery, picked, mapRemoved);
      const event = await createEvent({
        groupId,
        title,
        kind,
        startsAt,
        endsAt,
        locationName,
        address,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        capacity: cap,
        notes,
        occurrences: series?.ok ? series.occurrences : undefined,
      });
      haptics.success();
      router.replace({ pathname: '/events/[id]', params: { id: event.id } });
    } catch {
      haptics.error();
      setSubmitError('Could not create the event. Check your connection and try again.');
      setSaving(false);
    }
  }

  if (adminGroups.length === 0) {
    return (
      <Screen background="secondary">
        <Card>
          <AppText variant="heading">Admins and co-managers only</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            Only group admins and co-managers can add events. Create a group, or ask an admin of yours to post it.
          </AppText>
          <Button label="Back" variant="secondary" onPress={() => router.back()} style={{ marginTop: theme.space[5] }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen background="secondary">
      <SectionTitle>Group</SectionTitle>
      <OptionList options={adminGroups.map((g) => ({ value: g.id, label: g.name, description: g.sport }))} value={groupId} onChange={setGroupId} />
      {show('group') ? <AppText variant="caption">{show('group')}</AppText> : null}

      <SectionTitle style={{ marginTop: theme.space[7] }}>Type</SectionTitle>
      <OptionList
        options={[
          { value: 'practice', label: 'Practice' },
          { value: 'game', label: 'Game' },
          { value: 'social', label: 'Social' },
        ]}
        value={kind}
        onChange={(v) => setKind(v as EventKind)}
      />

      <SectionTitle style={{ marginTop: theme.space[7] }}>Details</SectionTitle>
      <TextField label="Title" placeholder="Practice" value={title} onChangeText={setTitle} error={show('title')} autoCapitalize="sentences" style={{ marginBottom: theme.space[5] }} />
      <TextField label="Date" placeholder="2026-09-20" value={date} onChangeText={setDate} error={show('date')} autoCapitalize="none" style={{ marginBottom: theme.space[5] }} />
      <View style={{ flexDirection: 'row', gap: theme.space[4], marginBottom: theme.space[5] }}>
        <TextField label="Starts" placeholder="18:00" value={startTime} onChangeText={setStartTime} error={show('startTime')} style={{ flex: 1 }} />
        <TextField label="Ends" placeholder="Optional" value={endTime} onChangeText={setEndTime} error={show('endTime')} style={{ flex: 1 }} />
      </View>
      <SectionTitle>Repeats</SectionTitle>
      <OptionList
        options={[
          { value: 'none', label: 'Does not repeat' },
          { value: 'weekly', label: 'Weekly', description: 'Same time on the days you pick' },
        ]}
        value={repeats}
        onChange={(v) => chooseRepeats(v as 'none' | 'weekly')}
      />
      {repeats === 'weekly' ? (
        <View style={{ gap: theme.space[4], marginTop: theme.space[4], marginBottom: theme.space[5] }}>
          <ChipGrid
            options={WEEKDAY_OPTIONS}
            value={weekdays}
            onChange={(d) => setWeekdays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]))}
          />
          <TextField label="Until" hint="Last date, yyyy-mm-dd. Up to a year." placeholder="2026-12-15" value={untilDate} onChangeText={setUntilDate} autoCapitalize="none" />
          <AppText variant="bodySmall" color={series && !series.ok ? 'primary' : 'secondary'}>
            {series?.ok
              ? `${series.occurrences.length} ${series.occurrences.length === 1 ? 'date' : 'dates'}, ${formatEventDate(series.occurrences[0].startsAt)} to ${formatEventDate(series.occurrences[series.occurrences.length - 1].startsAt)}.`
              : series
                ? weeklyErrorText(series.reason)
                : ''}
          </AppText>
        </View>
      ) : (
        <View style={{ marginBottom: theme.space[5] }} />
      )}

      <TextField label="Capacity" hint="Optional. Leave blank for unlimited." placeholder="Unlimited" value={capacity} onChangeText={setCapacity} error={show('capacity')} keyboardType="number-pad" style={{ marginBottom: theme.space[5] }} />
      <TextField label="Notes" placeholder="What to bring, where to park" value={notes} onChangeText={setNotes} multiline style={{ marginBottom: theme.space[5] }} />

      <SectionTitle>Location</SectionTitle>
      <TextField label="Place" placeholder="Riverside Park, Field 3" value={locationName} onChangeText={setLocationName} error={show('location')} style={{ marginBottom: theme.space[5] }} />
      <TextField
        label="Address"
        hint="Street and city. Used for the map and the forecast."
        placeholder="2101 Jesse E. Segovia St, Austin"
        value={address}
        onChangeText={setAddress}
        style={{ marginBottom: theme.space[4] }}
      />
      <View style={{ marginBottom: theme.space[7] }}>
        <LocationPicker
          query={placeQuery}
          name={locationName.trim()}
          address={address.trim()}
          value={picked}
          onChange={(value) => {
            setPicked(value);
            setMapRemoved(value === null);
          }}
        />
      </View>

      {submitError ? (
        <AppText variant="bodySmall" style={{ marginBottom: theme.space[4] }}>
          {submitError}
        </AppText>
      ) : null}
      <Button label={series?.ok && series.occurrences.length > 1 ? `Create ${series.occurrences.length} events` : 'Create event'} onPress={onSubmit} loading={saving} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} disabled={saving} style={{ marginTop: theme.space[3] }} />
    </Screen>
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
