import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { ANSWER_DAY_CHOICES, answerBySummary, answerDaysLabel, defaultAnswerDays } from '@/lib/answerBy';
import { useEvents, type EventKind, type EventSummary } from '@/lib/events';
import { formatEventDate, parseLocalDateTime, toDateKey } from '@/lib/format';
import { useGroups } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { moderationErrorText } from '@/lib/moderation';
import { WEEKDAY_SHORT, weeklyErrorText, weeklyOccurrences, type Weekday } from '@/lib/recurrence';
import { canManage, teamToolsErrorText } from '@/lib/teamTools';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { ChipGrid } from './ChipGrid';
import { DateTimeField } from './DateTimeField';
import { LocationPicker, resolveLocation, type PickedLocation } from './LocationPicker';
import { OptionList } from './OptionList';
import { Screen } from './Screen';
import { TextField } from './TextField';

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

const toMinutes = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const fromMinutes = (n: number) => {
  const c = Math.min(Math.max(n, 0), 23 * 60 + 59);
  return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
};

/** Local "hh:mm" (24-hour) of an ISO timestamp. */
function timeOf(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export type EventEditorProps = { mode: 'create'; presetGroupId?: string } | { mode: 'edit'; event: EventSummary };

/**
 * Create or edit an event. Create: pick a group the user manages, one-off or repeating weekly.
 * Edit: same fields minus group and repeat; for a repeating event, changes can apply to this
 * occurrence or to it and the following ones (their dates stay put). Dates and times are picked,
 * never typed: the native SwiftUI picker on iOS and the browser's date/time input on web (both
 * produce yyyy-mm-dd / hh:mm). The map position comes from the address (or the place name).
 */
export function EventEditor(props: EventEditorProps) {
  const theme = useTheme();
  const router = useRouter();
  const { myGroups } = useGroups();
  const { createEvent, updateEvent } = useEvents();
  const editing = props.mode === 'edit' ? props.event : null;

  const managedGroups = useMemo(() => myGroups.filter((g) => canManage(g.myRole)), [myGroups]);
  const [groupId, setGroupId] = useState<string>(editing?.groupId ?? (props.mode === 'create' ? props.presetGroupId ?? '' : ''));

  // Groups load asynchronously; default to the first managed group once available.
  useEffect(() => {
    if (!editing && !groupId && managedGroups[0]) setGroupId(managedGroups[0].id);
  }, [editing, groupId, managedGroups]);

  const [kind, setKind] = useState<EventKind>(editing?.kind ?? 'practice');
  // Follows the type's default (games: 2 days) until the organizer picks one themselves.
  const [answerDays, setAnswerDays] = useState<number | null>(editing ? editing.answerDays : defaultAnswerDays('practice'));
  const [answerDaysTouched, setAnswerDaysTouched] = useState(!!editing);
  const [assumeGoing, setAssumeGoing] = useState(editing?.assumeGoing ?? false);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [date, setDate] = useState(editing ? toDateKey(editing.startsAt) : toDateKey(new Date(Date.now() + 86_400_000).toISOString()));
  const [startTime, setStartTime] = useState(editing ? timeOf(editing.startsAt) : '18:00');
  const [endTime, setEndTime] = useState(editing?.endsAt ? timeOf(editing.endsAt) : '');
  const [locationName, setLocationName] = useState(editing?.locationName ?? '');
  const [address, setAddress] = useState(editing?.address ?? '');
  const [picked, setPicked] = useState<PickedLocation | null>(
    editing && editing.latitude !== null && editing.longitude !== null
      ? { coords: { latitude: editing.latitude, longitude: editing.longitude }, query: (editing.address || editing.locationName).trim() }
      : null,
  );
  const [mapRemoved, setMapRemoved] = useState(false);
  const [capacity, setCapacity] = useState(editing?.capacity ? String(editing.capacity) : '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [repeats, setRepeats] = useState<'none' | 'weekly'>('none');
  const [weekdays, setWeekdays] = useState<string[]>([]);
  const [untilDate, setUntilDate] = useState('');
  const [applyTo, setApplyTo] = useState<'this' | 'following'>('this');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>();

  const startsAt = parseLocalDateTime(date, startTime);
  const endsAt = endTime.trim() ? parseLocalDateTime(date, endTime) : null;
  const placeQuery = address.trim() || locationName.trim();
  const cap = capacity.trim() ? Number.parseInt(capacity, 10) : null;

  const series =
    !editing && repeats === 'weekly'
      ? weeklyOccurrences({ startDate: date, untilDate, startTime, endTime, weekdays: weekdays.map((d) => Number(d) as Weekday) })
      : null;

  const autoRemind = myGroups.find((g) => g.id === (editing?.groupId ?? groupId))?.autoRemind ?? false;
  // For a weekly series the first date stands for all of them.
  const answerSummary = answerBySummary(series?.ok ? series.occurrences[0].startsAt : startsAt, answerDays, autoRemind);

  /** Moving the start keeps the event's length, so the end follows along. */
  function changeStart(next: string) {
    const before = toMinutes(startTime);
    const after = toMinutes(next);
    const end = toMinutes(endTime);
    if (before !== null && after !== null && end !== null) setEndTime(fromMinutes(end + (after - before)));
    setStartTime(next);
  }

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
    date: !/^\d{4}-\d{2}-\d{2}$/.test(date.trim()) ? 'Pick a date.' : undefined,
    startTime: !startsAt ? 'Pick a start time.' : undefined,
    endTime: endTime.trim() && (!endsAt || endsAt <= (startsAt ?? '')) ? 'End must be after start.' : undefined,
    location: locationName.trim().length === 0 ? 'Where is it?' : undefined,
    capacity: capacity.trim() && (cap === null || Number.isNaN(cap) || cap < 1) ? 'Capacity must be a whole number.' : undefined,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const show = (key: keyof typeof errors) => (submitted ? errors[key] : undefined);

  async function onSubmit() {
    setSubmitted(true);
    if (hasErrors || !startsAt) {
      haptics.error();
      return;
    }
    setSaving(true);
    setSubmitError(undefined);
    try {
      const coords = await resolveLocation(placeQuery, picked, mapRemoved);
      const details = {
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
        answerDays,
        assumeGoing,
      };
      if (editing) {
        await updateEvent(editing.id, details, applyTo === 'following');
        haptics.success();
        router.back();
      } else {
        const event = await createEvent({ ...details, groupId, occurrences: series?.ok ? series.occurrences : undefined });
        haptics.success();
        router.replace({ pathname: '/events/[id]', params: { id: event.id } });
      }
    } catch (e) {
      haptics.error();
      setSubmitError(editing ? teamToolsErrorText(e) : (moderationErrorText(e) ?? 'Could not create the event. Check your connection and try again.'));
      setSaving(false);
    }
  }

  if (!editing && managedGroups.length === 0) {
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

  const submitLabel = editing ? 'Save changes' : series?.ok && series.occurrences.length > 1 ? `Create ${series.occurrences.length} events` : 'Create event';

  return (
    <Screen background="secondary">
      {editing ? null : (
        <>
          <SectionTitle>Group</SectionTitle>
          <OptionList options={managedGroups.map((g) => ({ value: g.id, label: g.name, description: g.sport }))} value={groupId} onChange={setGroupId} />
          {show('group') ? <AppText variant="caption">{show('group')}</AppText> : null}
        </>
      )}

      {editing?.seriesId ? (
        <>
          <SectionTitle>Apply changes to</SectionTitle>
          <OptionList
            options={[
              { value: 'this', label: 'This event only' },
              { value: 'following', label: 'This and following', description: 'Later dates keep their own day and time' },
            ]}
            value={applyTo}
            onChange={(v) => setApplyTo(v as 'this' | 'following')}
          />
        </>
      ) : null}

      <SectionTitle style={editing && !editing.seriesId ? undefined : { marginTop: theme.space[7] }}>Type</SectionTitle>
      <OptionList
        options={[
          { value: 'practice', label: 'Practice' },
          { value: 'game', label: 'Game' },
          { value: 'social', label: 'Social' },
        ]}
        value={kind}
        onChange={(v) => {
          setKind(v as EventKind);
          if (!answerDaysTouched) setAnswerDays(defaultAnswerDays(v as EventKind));
        }}
      />
      {editing && editing.kind === 'game' && kind !== 'game' && editing.scoreUs !== null ? (
        <AppText variant="caption" color="secondary" style={{ marginTop: theme.space[2] }}>
          Changing the type removes the game's score.
        </AppText>
      ) : null}

      <SectionTitle style={{ marginTop: theme.space[7] }}>Details</SectionTitle>
      <TextField label="Title" placeholder="Practice" value={title} onChangeText={setTitle} error={show('title')} autoCapitalize="sentences" style={{ marginBottom: theme.space[5] }} />
      <View style={{ gap: theme.space[3], marginBottom: theme.space[5] }}>
        <DateTimeField label="Date" mode="date" value={date} onChange={setDate} minDate={editing ? undefined : toDateKey(new Date().toISOString())} error={show('date')} />
        <DateTimeField label="Starts" mode="time" value={startTime} onChange={changeStart} error={show('startTime')} />
        {endTime ? (
          <>
            <DateTimeField label="Ends" mode="time" value={endTime} onChange={setEndTime} error={show('endTime')} />
            <Button label="Remove end time" variant="ghost" size="sm" onPress={() => setEndTime('')} style={{ alignSelf: 'flex-start' }} />
          </>
        ) : (
          <Button
            label="Add end time"
            variant="secondary"
            size="sm"
            onPress={() => setEndTime(fromMinutes((toMinutes(startTime) ?? 18 * 60) + 60))}
            style={{ alignSelf: 'flex-start' }}
          />
        )}
      </View>

      {editing ? (
        editing.seriesId && applyTo === 'following' ? (
          <AppText variant="caption" color="secondary" style={{ marginBottom: theme.space[5] }}>
            The date and time change only this event; everything else also applies to the following ones.
          </AppText>
        ) : null
      ) : (
        <>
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
              <DateTimeField label="Until" mode="date" hint="Last date. Up to a year." value={untilDate} onChange={setUntilDate} minDate={date} maxDate={addDays(date, 365)} />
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
        </>
      )}

      <SectionTitle>Answer by</SectionTitle>
      <ChipGrid
        options={ANSWER_DAY_CHOICES.map((d) => ({ value: d === null ? 'none' : String(d), label: answerDaysLabel(d) }))}
        value={answerDays === null ? 'none' : String(answerDays)}
        onChange={(v) => {
          setAnswerDaysTouched(true);
          setAnswerDays(v === 'none' ? null : Number(v));
        }}
      />
      {assumeGoing ? (
        <AppText variant="caption" color="secondary" style={{ marginTop: theme.space[3] }}>
          With everyone counted as going, there's no deadline to chase and no automatic reminder.
        </AppText>
      ) : startsAt ? (
        <View style={{ gap: theme.space[1], marginTop: theme.space[3], marginBottom: theme.space[2] }}>
          <AppText variant="bodySmall">{answerSummary.seen}</AppText>
          <AppText variant="caption" color="secondary">
            {answerSummary.auto}
          </AppText>
        </View>
      ) : null}
      <AppText variant="caption" color="secondary" style={{ marginBottom: theme.space[5] }}>
        {editing?.seriesId && applyTo === 'following'
          ? 'Each date gets its own deadline. Late answers still count; organizers see them marked "late".'
          : 'Late answers still count; organizers see them marked "late".'}
      </AppText>

      <SectionTitle>Default answer</SectionTitle>
      <OptionList
        options={[
          { value: 'ask', label: 'Ask everyone', description: 'People with no answer show as not answered' },
          { value: 'going', label: 'Count everyone as going', description: 'Unless they say Maybe or Can’t go. Nobody is reminded.' },
        ]}
        value={assumeGoing ? 'going' : 'ask'}
        onChange={(v) => setAssumeGoing(v === 'going')}
      />
      <View style={{ marginBottom: theme.space[5] }} />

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

      {editing ? (
        <AppText variant="caption" color="secondary" style={{ marginBottom: theme.space[4] }}>
          If the time or place changes, everyone in the group gets a notification.
        </AppText>
      ) : null}
      {submitError ? (
        <AppText variant="bodySmall" style={{ marginBottom: theme.space[4] }}>
          {submitError}
        </AppText>
      ) : null}
      <Button label={submitLabel} onPress={onSubmit} loading={saving} />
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
