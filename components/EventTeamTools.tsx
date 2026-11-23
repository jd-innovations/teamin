import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import type { EventSummary } from '@/lib/events';
import { useEvents } from '@/lib/events';
import type { GroupMember } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { resultLabel } from '@/lib/recurrence';
import {
  addSlot,
  claimSlot,
  loadAttendance,
  loadSlots,
  releaseSlot,
  removeSlot,
  setAttendance,
  SLOT_LABEL_MAX,
  SLOTS_PER_EVENT,
  teamToolsErrorText,
  type AttendanceStatus,
  type Slot,
} from '@/lib/teamTools';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Card } from './Card';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
      {children.toUpperCase()}
    </AppText>
  );
}

const nameOf = (members: GroupMember[], userId: string) => members.find((m) => m.userId === userId)?.displayName ?? 'Former member';

// Result (games) --------------------------------------------------------------------------------

/** Final score for a game. Everyone sees it once entered; managers can enter or change it. */
export function EventResultSection({ event, canEdit }: { event: EventSummary; canEdit: boolean }) {
  const theme = useTheme();
  const { setResult } = useEvents();
  const [editing, setEditing] = useState(false);
  const [opponent, setOpponent] = useState(event.opponent);
  const [us, setUs] = useState(event.scoreUs === null ? '' : String(event.scoreUs));
  const [them, setThem] = useState(event.scoreThem === null ? '' : String(event.scoreThem));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (event.kind !== 'game') return null;
  const started = new Date(event.startsAt).getTime() <= Date.now();
  const hasScore = event.scoreUs !== null && event.scoreThem !== null;
  if (!hasScore && !event.opponent && !canEdit) return null;

  function open() {
    setOpponent(event.opponent);
    setUs(event.scoreUs === null ? '' : String(event.scoreUs));
    setThem(event.scoreThem === null ? '' : String(event.scoreThem));
    setError(null);
    setEditing(true);
  }

  const parse = (v: string) => (v.trim() === '' ? null : Number.parseInt(v, 10));
  const scoreUs = parse(us);
  const scoreThem = parse(them);
  const invalid =
    (scoreUs === null) !== (scoreThem === null) ||
    [scoreUs, scoreThem].some((n) => n !== null && (Number.isNaN(n) || n < 0 || n > 999)) ||
    opponent.trim().length > 80;

  async function save() {
    if (invalid) {
      haptics.error();
      setError('Enter both scores (0–999), or leave both empty.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setResult(event.id, { opponent, scoreUs, scoreThem });
      haptics.success();
      setEditing(false);
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ marginBottom: theme.space[7] }}>
      <SectionTitle>Result</SectionTitle>
      <Card style={{ gap: theme.space[3] }}>
        {hasScore ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
            <AppText variant="display">{`${event.scoreUs}–${event.scoreThem}`}</AppText>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{{ W: 'Win', L: 'Loss', T: 'Tie' }[resultLabel({ scoreUs: event.scoreUs!, scoreThem: event.scoreThem! })]}</AppText>
              {event.opponent ? (
                <AppText variant="bodySmall" color="secondary">{`vs. ${event.opponent}`}</AppText>
              ) : null}
            </View>
          </View>
        ) : (
          <AppText color="secondary">
            {event.opponent ? `vs. ${event.opponent}. ` : ''}
            {started ? 'No score yet.' : 'Add the score after the game.'}
          </AppText>
        )}
        {canEdit ? (
          <Button label={hasScore ? 'Edit result' : 'Add result'} variant="secondary" size="sm" onPress={open} />
        ) : null}
      </Card>

      <Sheet visible={editing} onClose={() => setEditing(false)}>
        <AppText variant="heading">Game result</AppText>
        <TextField label="Opponent" placeholder="Barton Creek FC" value={opponent} onChangeText={setOpponent} maxLength={80} />
        <View style={{ flexDirection: 'row', gap: theme.space[4] }}>
          <TextField label="Us" placeholder="0" value={us} onChangeText={setUs} keyboardType="number-pad" maxLength={3} style={{ flex: 1 }} />
          <TextField label="Them" placeholder="0" value={them} onChangeText={setThem} keyboardType="number-pad" maxLength={3} style={{ flex: 1 }} />
        </View>
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        <Button label="Save" onPress={() => void save()} loading={busy} />
        <Button label="Cancel" variant="ghost" onPress={() => setEditing(false)} disabled={busy} />
      </Sheet>
    </View>
  );
}

// Sign-up slots ---------------------------------------------------------------------------------

/** Snacks, volunteers, carpool seats. Members claim a spot; managers add and remove slots. */
export function EventSlotsSection({ eventId, myId, members, canEdit }: { eventId: string; myId: string; members: GroupMember[]; canEdit: boolean }) {
  const theme = useTheme();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [spots, setSpots] = useState('1');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setSlots(await loadSlots(eventId));
    } catch {
      setSlots([]);
    }
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(slotId: string, action: () => Promise<void>) {
    setBusySlot(slotId);
    setError(null);
    try {
      await action();
      haptics.success();
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    } finally {
      await load();
      setBusySlot(null);
    }
  }

  const spotCount = Number.parseInt(spots, 10);
  const addInvalid = label.trim().length === 0 || label.trim().length > SLOT_LABEL_MAX || Number.isNaN(spotCount) || spotCount < 1 || spotCount > 50;

  async function add() {
    if (addInvalid) {
      haptics.error();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await addSlot(eventId, label, spotCount, slots?.length ?? 0);
      haptics.success();
      setAdding(false);
      setLabel('');
      setSpots('1');
      await load();
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    } finally {
      setSaving(false);
    }
  }

  if (slots === null) return null;
  if (slots.length === 0 && !canEdit) return null;

  return (
    <View style={{ marginBottom: theme.space[7] }}>
      <SectionTitle>Sign-ups</SectionTitle>
      <Card padded={false}>
        {slots.length === 0 ? (
          <AppText color="secondary" style={{ padding: theme.space[5] }}>
            Add slots for snacks, volunteers or carpool seats. Members sign up from here.
          </AppText>
        ) : (
          slots.map((slot, i) => {
            const mine = slot.claimedBy.includes(myId);
            const full = slot.claimedBy.length >= slot.spots;
            return (
              <View
                key={slot.id}
                style={{
                  padding: theme.space[5],
                  gap: theme.space[3],
                  borderBottomWidth: i < slots.length - 1 ? theme.borderWidth.thin : 0,
                  borderBottomColor: theme.color.border.subtle,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyStrong">{slot.label}</AppText>
                    <AppText variant="bodySmall" color="secondary">
                      {`${slot.claimedBy.length} of ${slot.spots} ${slot.spots === 1 ? 'spot' : 'spots'} taken`}
                      {slot.claimedBy.length > 0 ? ` · ${slot.claimedBy.map((id) => (id === myId ? 'You' : nameOf(members, id))).join(', ')}` : ''}
                    </AppText>
                  </View>
                  {canEdit ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${slot.label}`}
                      hitSlop={theme.space[2]}
                      onPress={() => void run(slot.id, () => removeSlot(slot.id))}
                      disabled={busySlot === slot.id}
                    >
                      <Ionicons name="trash-outline" size={theme.space[5]} color={theme.color.icon.secondary} />
                    </Pressable>
                  ) : null}
                </View>
                {mine ? (
                  <Button label="Leave this slot" variant="ghost" size="sm" loading={busySlot === slot.id} onPress={() => void run(slot.id, () => releaseSlot(slot.id))} />
                ) : full ? null : (
                  <Button label="Sign up" variant="secondary" size="sm" loading={busySlot === slot.id} onPress={() => void run(slot.id, () => claimSlot(slot.id))} />
                )}
              </View>
            );
          })
        )}
      </Card>
      {error ? (
        <AppText variant="bodySmall" style={{ marginTop: theme.space[3] }}>
          {error}
        </AppText>
      ) : null}
      {canEdit && slots.length < SLOTS_PER_EVENT ? (
        <Button label="Add sign-up slot" variant="secondary" size="sm" onPress={() => setAdding(true)} style={{ marginTop: theme.space[3] }} />
      ) : null}

      <Sheet visible={adding} onClose={() => setAdding(false)}>
        <AppText variant="heading">New sign-up slot</AppText>
        <TextField label="What's needed" placeholder="Orange slices, Driver, Scorekeeper" value={label} onChangeText={setLabel} maxLength={SLOT_LABEL_MAX} />
        <TextField label="Spots" hint="How many people can sign up (1–50)." value={spots} onChangeText={setSpots} keyboardType="number-pad" maxLength={2} />
        <Button label="Add slot" onPress={() => void add()} loading={saving} disabled={addInvalid} />
        <Button label="Cancel" variant="ghost" onPress={() => setAdding(false)} disabled={saving} />
      </Sheet>
    </View>
  );
}

// Attendance --------------------------------------------------------------------------------------

const ATTENDANCE_OPENS_MS = 30 * 60 * 1000;

/**
 * Managers mark who showed up, from 30 minutes before the start. Members only see their own mark
 * (the server returns nothing else to them).
 */
export function EventAttendanceSection({ event, myId, members, canEdit }: { event: EventSummary; myId: string; members: GroupMember[]; canEdit: boolean }) {
  const theme = useTheme();
  const [marks, setMarks] = useState<Map<string, AttendanceStatus> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = new Date(event.startsAt).getTime() - ATTENDANCE_OPENS_MS <= Date.now();

  useEffect(() => {
    if (!open) return;
    let active = true;
    loadAttendance(event.id)
      .then((m) => active && setMarks(m))
      .catch(() => active && setMarks(new Map()));
    return () => {
      active = false;
    };
  }, [event.id, open]);

  if (!open || marks === null) return null;

  if (!canEdit) {
    const mine = marks.get(myId);
    if (!mine) return null;
    return (
      <View style={{ marginBottom: theme.space[7] }}>
        <SectionTitle>Attendance</SectionTitle>
        <Card>
          <AppText>{mine === 'present' ? 'You were marked present.' : 'You were marked absent.'}</AppText>
        </Card>
      </View>
    );
  }

  async function mark(userId: string, status: AttendanceStatus) {
    const current = marks?.get(userId);
    const next = current === status ? null : status; // tapping the active choice clears it
    setBusy(userId);
    setError(null);
    try {
      await setAttendance(event.id, userId, next);
      haptics.selection();
      setMarks((prev) => {
        const copy = new Map(prev);
        if (next) copy.set(userId, next);
        else copy.delete(userId);
        return copy;
      });
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    } finally {
      setBusy(null);
    }
  }

  const present = [...marks.values()].filter((s) => s === 'present').length;

  return (
    <View style={{ marginBottom: theme.space[7] }}>
      <SectionTitle>{`Attendance · ${present} of ${members.length} present`}</SectionTitle>
      <Card padded={false}>
        {members.map((m, i) => {
          const status = marks.get(m.userId);
          return (
            <View
              key={m.userId}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[3],
                paddingHorizontal: theme.space[5],
                paddingVertical: theme.space[3],
                borderBottomWidth: i < members.length - 1 ? theme.borderWidth.thin : 0,
                borderBottomColor: theme.color.border.subtle,
              }}
            >
              <Avatar name={m.displayName} uri={m.avatarUrl} size="sm" />
              <AppText style={{ flex: 1 }}>
                {m.displayName}
                {m.userId === myId ? ' (you)' : ''}
              </AppText>
              {busy === m.userId ? <ActivityIndicator color={theme.color.icon.secondary} /> : null}
              <MarkButton label="Present" selected={status === 'present'} onPress={() => void mark(m.userId, 'present')} disabled={busy !== null} />
              <MarkButton label="Absent" selected={status === 'absent'} onPress={() => void mark(m.userId, 'absent')} disabled={busy !== null} />
            </View>
          );
        })}
      </Card>
      {error ? (
        <AppText variant="bodySmall" style={{ marginTop: theme.space[3] }}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

function MarkButton({ label, selected, onPress, disabled }: { label: string; selected: boolean; onPress: () => void; disabled: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        paddingHorizontal: theme.space[3],
        minHeight: theme.space[8],
        justifyContent: 'center',
        borderRadius: theme.radius.full,
        borderWidth: theme.borderWidth.thin,
        borderColor: selected ? theme.color.action.primary.background : theme.color.action.secondary.border,
        backgroundColor: selected
          ? theme.color.action.primary.background
          : pressed
            ? theme.color.action.secondary.backgroundPressed
            : theme.color.action.secondary.background,
      })}
    >
      <AppText variant="label" color={selected ? 'inverse' : 'primary'}>
        {label}
      </AppText>
    </Pressable>
  );
}
