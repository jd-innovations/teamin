import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { AppText, Button, Card, OptionList, Screen, TextField } from '@/components';
import { useEvents, type EventKind } from '@/lib/events';
import { parseLocalDateTime, toDateKey } from '@/lib/format';
import { useGroups } from '@/lib/groups';
import { useTheme } from '@/theme';

/**
 * Admin-only event creation. Date and time are plain text fields for now
 * (yyyy-mm-dd / hh:mm) so the form works identically on iOS and web; a native
 * picker can replace them without changing the data flow.
 */
export default function CreateEventScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { groupId: presetGroupId } = useLocalSearchParams<{ groupId?: string }>();
  const { myGroups } = useGroups();
  const { createEvent } = useEvents();

  const adminGroups = useMemo(() => myGroups.filter((g) => g.myRole === 'admin'), [myGroups]);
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
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [capacity, setCapacity] = useState('');
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>();

  const startsAt = parseLocalDateTime(date, startTime);
  const endsAt = endTime.trim() ? parseLocalDateTime(date, endTime) : null;
  const lat = latitude.trim() ? Number(latitude) : null;
  const lng = longitude.trim() ? Number(longitude) : null;
  const cap = capacity.trim() ? Number.parseInt(capacity, 10) : null;

  const errors = {
    group: !groupId ? 'Pick a group.' : undefined,
    title: title.trim().length < 2 ? 'Give the event a title.' : undefined,
    date: !/^\d{4}-\d{2}-\d{2}$/.test(date.trim()) ? 'Use yyyy-mm-dd.' : undefined,
    startTime: !startsAt ? 'Use hh:mm, 24-hour.' : undefined,
    endTime: endTime.trim() && (!endsAt || endsAt <= (startsAt ?? '')) ? 'End must be after start.' : undefined,
    location: locationName.trim().length === 0 ? 'Where is it?' : undefined,
    coords:
      (latitude.trim() || longitude.trim()) && (lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng))
        ? 'Enter both latitude and longitude as numbers, or leave both blank.'
        : undefined,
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
      const event = await createEvent({
        groupId,
        title,
        kind,
        startsAt,
        endsAt,
        locationName,
        address,
        latitude: lat,
        longitude: lng,
        capacity: cap,
        notes,
      });
      router.replace({ pathname: '/events/[id]', params: { id: event.id } });
    } catch {
      setSubmitError('Could not create the event. Check your connection and try again.');
      setSaving(false);
    }
  }

  if (adminGroups.length === 0) {
    return (
      <Screen background="secondary">
        <Card>
          <AppText variant="heading">Admins only</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            Only group admins can add events. Create a group, or ask an admin of yours to post it.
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
      <TextField label="Capacity" hint="Optional. Leave blank for unlimited." placeholder="Unlimited" value={capacity} onChangeText={setCapacity} error={show('capacity')} keyboardType="number-pad" style={{ marginBottom: theme.space[5] }} />
      <TextField label="Notes" placeholder="What to bring, where to park" value={notes} onChangeText={setNotes} multiline style={{ marginBottom: theme.space[5] }} />

      <SectionTitle>Location</SectionTitle>
      <TextField label="Place" placeholder="Riverside Park, Field 3" value={locationName} onChangeText={setLocationName} error={show('location')} style={{ marginBottom: theme.space[5] }} />
      <TextField label="Address" placeholder="Optional" value={address} onChangeText={setAddress} style={{ marginBottom: theme.space[5] }} />
      <View style={{ flexDirection: 'row', gap: theme.space[4] }}>
        <TextField label="Latitude" placeholder="30.2445" value={latitude} onChangeText={setLatitude} keyboardType="decimal-pad" style={{ flex: 1 }} />
        <TextField label="Longitude" placeholder="-97.7501" value={longitude} onChangeText={setLongitude} keyboardType="decimal-pad" style={{ flex: 1 }} />
      </View>
      <AppText variant="caption" color={show('coords') ? 'primary' : 'tertiary'} style={{ marginTop: theme.space[2], marginBottom: theme.space[7] }}>
        {show('coords') ?? 'Coordinates enable the map and forecast. Address search comes later.'}
      </AppText>

      {submitError ? (
        <AppText variant="bodySmall" style={{ marginBottom: theme.space[4] }}>
          {submitError}
        </AppText>
      ) : null}
      <Button label="Create event" onPress={onSubmit} loading={saving} />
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
