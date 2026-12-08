import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  ActionMenu,
  AnswerByChip,
  AddToCalendar,
  AppText,
  Avatar,
  Button,
  Card,
  EventKindBadge,
  Location,
  ReminderToggle,
  ReportSheet,
  ResponsePicker,
  Screen,
  TextField,
  Weather,
  type ActionMenuOption,
} from '@/components';
import { EventAttendanceSection, EventResultSection, EventSlotsSection } from '@/components/EventTeamTools';
import { useEvents, type EventResponse, type EventResponseChoice } from '@/lib/events';
import { formatEventDate, formatEventTimeRange } from '@/lib/format';
import { useGroups, type GroupMember } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { LIVE_ACTIVITY_WINDOW_MS, useLiveActivity } from '@/lib/liveActivity';
import { useSafety } from '@/lib/safety';
import { useSession } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { ASSUMED_PROMPT, goingText } from '@/lib/assumeGoing';
import { answerByDate, answerByState, autoRemindDate, isLateAnswer, shortWhen } from '@/lib/answerBy';
import { canManage, loadLastReminder, remindUnanswered, teamToolsErrorText, type EventReminder } from '@/lib/teamTools';
import { reminderState, remindButtonText, unansweredCountText, unansweredMembers } from '@/lib/unanswered';
import { useTheme } from '@/theme';

export default function EventDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getEvent, getResponses, deleteEvent } = useEvents();
  const { getGroup, getMembers } = useGroups();
  const { user } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { report } = useSafety();

  const event = getEvent(id);
  const group = event ? getGroup(event.groupId) : undefined;
  const members = event ? getMembers(event.groupId) : [];
  const manager = canManage(group?.myRole);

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
  const capacityLabel = goingText(event.goingCount, event.assumedCount, event.capacity);
  const eventId = event.id;
  const upcoming = new Date(event.startsAt).getTime() > Date.now();
  const unanswered = unansweredMembers(members, responses);

  async function remove(following: boolean) {
    setDeleteError(null);
    try {
      await deleteEvent(eventId, following);
      haptics.success();
      router.back();
    } catch (e) {
      haptics.error();
      setDeleteError(teamToolsErrorText(e));
    }
  }

  // Managers edit and delete; everyone else in the group can report the event.
  const menuOptions: ActionMenuOption[] = manager
    ? [
        { label: 'Edit event', onPress: () => router.push({ pathname: '/events/edit/[id]', params: { id: eventId } }) },
        ...(event.seriesId
          ? [
              { label: 'Delete this event', destructive: true, onPress: () => void remove(false) },
              { label: 'Delete this and following', destructive: true, onPress: () => void remove(true) },
            ]
          : [{ label: 'Delete event', destructive: true, onPress: () => void remove(false) }]),
      ]
    : [{ label: 'Report event', destructive: true, onPress: () => setReporting(true) }];
  const showMenu = manager || (group?.myRole != null && isSupabaseConfigured);

  const due = answerByDate(event.startsAt, event.answerDays);
  const dueForOrganizers = due
    ? due.getTime() > Date.now()
      ? `Answers due ${shortWhen(due)}.`
      : `Answers were due ${shortWhen(due)}. Later answers are marked "Late".`
    : null;

  return (
    <Screen background="secondary">
      <Stack.Screen
        options={{
          title: event.title,
          headerRight: showMenu
            ? () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Event options"
                  hitSlop={theme.space[3]}
                  onPress={() => setMenuOpen(true)}
                  style={{ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name="ellipsis-horizontal" size={theme.space[7]} color={theme.color.icon.primary} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ActionMenu
        visible={menuOpen}
        title={manager && event.seriesId ? 'This event repeats' : undefined}
        options={menuOptions}
        onClose={() => setMenuOpen(false)}
      />
      <ReportSheet
        visible={reporting}
        title="Report event"
        target="event"
        quote={event.title}
        onClose={() => setReporting(false)}
        onSubmit={(input) => report({ type: 'event', id: eventId }, input)}
      />
      {deleteError ? (
        <AppText variant="bodySmall" style={{ marginBottom: theme.space[4] }}>
          {deleteError}
        </AppText>
      ) : null}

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
        <Weather latitude={event.latitude} longitude={event.longitude} startsAt={event.startsAt} place={event.locationName} />
        <ReminderToggle eventId={event.id} title={event.title} startsAt={event.startsAt} />
        <LockScreenButton eventId={event.id} startsAt={event.startsAt} />
        <AddToCalendar event={event} groupName={group?.name ?? 'TeamIn'} />
        {event.notes ? (
          <Card>
            <AppText>{event.notes}</AppText>
          </Card>
        ) : null}
      </View>

      {isSupabaseConfigured ? <EventResultSection event={event} canEdit={manager} /> : null}

      <SectionTitle>Your response</SectionTitle>
      {upcoming && event.myAssumed ? (
        <AppText variant="bodySmall" color="secondary" style={{ marginBottom: theme.space[3] }}>
          {ASSUMED_PROMPT}
        </AppText>
      ) : upcoming && !event.myResponse && !event.assumeGoing ? (
        <AnswerByLine startsAt={event.startsAt} answerDays={event.answerDays} />
      ) : null}
      <ResponseForm eventId={event.id} current={event.myResponse} isFull={event.isFull} />

      <SectionTitle style={{ marginTop: theme.space[7] }}>{`Responses · ${capacityLabel}`}</SectionTitle>
      {manager && dueForOrganizers ? (
        <AppText variant="caption" color="secondary" style={{ marginTop: -theme.space[1], marginBottom: theme.space[3] }}>
          {dueForOrganizers}
        </AppText>
      ) : null}
      {responses.length === 0 ? (
        <Card>
          <AppText color="secondary">Nothing yet. Answers show up here as people reply.</AppText>
        </Card>
      ) : (
        <Card padded={false}>
          {responses.map((r, i) => (
            <ResponseRow
              key={r.userId}
              response={r}
              late={manager && isLateAnswer(r.respondedAt, event.startsAt, event.answerDays)}
              showDivider={i < responses.length - 1}
            />
          ))}
        </Card>
      )}

      {/* Upcoming events only: after the start, attendance (below) is what counts. Organizers see who; members the count. */}
      {upcoming && unanswered.length > 0 && event.assumeGoing ? (
        manager ? (
          <AssumedSection members={unanswered} myId={user.id} />
        ) : (
          <AppText variant="bodySmall" color="secondary" style={{ marginTop: theme.space[3] }}>
            {unanswered.length === 1 ? '1 more person counts as going (no answer).' : `${unanswered.length} more people count as going (no answer).`}
          </AppText>
        )
      ) : upcoming && unanswered.length > 0 ? (
        manager ? (
          <UnansweredSection
            eventId={eventId}
            eventTitle={event.title}
            unanswered={unanswered}
            myId={user.id}
            autoRemindAt={group?.autoRemind ? autoRemindDate(event.startsAt, event.answerDays) : null}
          />
        ) : (
          <AppText variant="bodySmall" color="secondary" style={{ marginTop: theme.space[3] }}>
            {unansweredCountText(unanswered.length)}
          </AppText>
        )
      ) : null}

      {isSupabaseConfigured ? (
        <View style={{ marginTop: theme.space[7] }}>
          <EventSlotsSection eventId={event.id} myId={user.id} members={members} canEdit={manager} />
          <EventAttendanceSection event={event} myId={user.id} members={members} canEdit={manager} />
        </View>
      ) : null}
    </Screen>
  );
}

/** iOS Live Activity: put this event's countdown on the Lock Screen and in the Dynamic Island. */
function LockScreenButton({ eventId, startsAt }: { eventId: string; startsAt: string }) {
  const theme = useTheme();
  const live = useLiveActivity();
  const [busy, setBusy] = useState(false);
  if (!live.supported) return null;

  const msUntil = new Date(startsAt).getTime() - Date.now();
  if (msUntil <= 0) return null;
  const showing = live.eventId === eventId;
  const tooEarly = msUntil > LIVE_ACTIVITY_WINDOW_MS;

  async function toggle() {
    setBusy(true);
    try {
      if (showing) await live.hide();
      else await live.showEvent(eventId);
      haptics.success();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: theme.space[3] }}>
      <AppText variant="bodyStrong">Lock Screen countdown</AppText>
      <AppText variant="bodySmall" color="secondary">
        {tooEarly
          ? 'Available in the 8 hours before it starts.'
          : showing
            ? 'Showing on your Lock Screen and in the Dynamic Island.'
            : 'Show a countdown to this event on your Lock Screen.'}
      </AppText>
      {tooEarly ? null : (
        <Button label={showing ? 'Remove from Lock Screen' : 'Show on Lock Screen'} variant="secondary" size="sm" loading={busy} onPress={() => void toggle()} />
      )}
    </Card>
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

/** Organizers, events that count everyone as going (Batch C): the people with no answer, listed as assumed. */
function AssumedSection({ members, myId }: { members: GroupMember[]; myId: string }) {
  const theme = useTheme();
  return (
    <>
      <SectionTitle style={{ marginTop: theme.space[7] }}>{`Going (assumed) · ${members.length}`}</SectionTitle>
      <Card padded={false}>
        {members.map((m, i) => (
          <View
            key={m.userId}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[4],
              paddingHorizontal: theme.space[5],
              paddingVertical: theme.space[4],
              borderBottomWidth: i < members.length - 1 ? theme.borderWidth.thin : 0,
              borderBottomColor: theme.color.border.subtle,
            }}
          >
            <Avatar name={m.displayName} uri={m.avatarUrl} size="sm" />
            <AppText style={{ flex: 1 }}>
              {m.displayName}
              {m.userId === myId ? ' (you)' : ''}
            </AppText>
            <AppText variant="label" color="secondary">
              No answer
            </AppText>
          </View>
        ))}
      </Card>
      <AppText variant="caption" color="secondary" style={{ marginTop: theme.space[2] }}>
        This event counts everyone as going unless they say otherwise, so nobody is reminded. Only organizers see this
        list. They don't take capacity spots.
      </AppText>
    </>
  );
}

/** "Answer by Thu 10:00 AM" above the picker, or the passed note (Batch B). Hidden once you've answered. */
function AnswerByLine({ startsAt, answerDays }: { startsAt: string; answerDays: number | null }) {
  const theme = useTheme();
  const due = answerByState(startsAt, answerDays);
  if (due.kind === 'none') return null;
  return (
    <View style={{ gap: theme.space[2], marginBottom: theme.space[3], alignItems: 'flex-start' }}>
      <AnswerByChip text={due.text} />
      {due.kind === 'passed' ? (
        <AppText variant="caption" color="secondary">
          The answer-by time has passed. You can still answer; your organizer will see it came in late.
        </AppText>
      ) : null}
    </View>
  );
}

function ResponseRow({ response, late, showDivider }: { response: EventResponse; late: boolean; showDivider: boolean }) {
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
      {late ? (
        <View
          accessibilityLabel="Answered after the deadline"
          style={{
            paddingHorizontal: theme.space[2],
            borderRadius: theme.radius.sm,
            borderWidth: theme.borderWidth.thin,
            borderColor: theme.color.border.default,
          }}
        >
          <AppText variant="caption" color="secondary">
            Late
          </AppText>
        </View>
      ) : null}
      <AppText variant="label" color={response.response === 'yes' && !response.waitlisted ? 'primary' : 'secondary'}>
        {label}
        {guests}
      </AppText>
    </View>
  );
}

/**
 * Organizers only: who hasn't answered, and the Remind button (docs/remind-design.md). The server decides who gets the
 * reminder (everyone here but you) and allows one per event per day; the last one is read back so the locked state
 * survives leaving the screen.
 */
function UnansweredSection({
  eventId,
  eventTitle,
  unanswered,
  myId,
  autoRemindAt,
}: {
  eventId: string;
  eventTitle: string;
  unanswered: GroupMember[];
  myId: string;
  /** When the team's automatic reminder goes out; null when the team has it off. */
  autoRemindAt: Date | null;
}) {
  const theme = useTheme();
  const [last, setLast] = useState<EventReminder | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let live = true;
    loadLastReminder(eventId)
      .then((r) => {
        if (!live) return;
        setLast(r);
        setLoaded(true);
      })
      .catch(() => {
        // The button still works; the server enforces the daily limit and says so.
        if (live) setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [eventId]);

  // The sender isn't reminded (the server leaves them out too).
  const toRemind = unanswered.filter((m) => m.userId !== myId);
  const state = reminderState(last?.sentAt, new Date(), last?.automatic ?? false);
  const autoPending = autoRemindAt !== null && autoRemindAt.getTime() > Date.now() && !last?.automatic;
  const count = toRemind.length;

  async function send() {
    setError(null);
    setSending(true);
    try {
      const { sentAt } = await remindUnanswered(eventId);
      setLast({ sentAt, recipients: new Set(toRemind.map((m) => m.userId)), automatic: false });
      haptics.success();
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
      // Someone else may have just reminded; show their time.
      loadLastReminder(eventId).then(setLast, () => undefined);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <SectionTitle style={{ marginTop: theme.space[7] }}>{`No answer yet (${unanswered.length})`}</SectionTitle>
      <Card padded={false}>
        {unanswered.map((m, i) => (
          <UnansweredRow
            key={m.userId}
            member={m}
            isMe={m.userId === myId}
            reminded={last?.recipients.has(m.userId) ?? false}
            showDivider={i < unanswered.length - 1}
          />
        ))}
      </Card>
      <AppText variant="caption" color="secondary" style={{ marginTop: theme.space[2] }}>
        Only organizers see this list.
      </AppText>

      {isSupabaseConfigured && loaded && (count > 0 || !state.canRemind) ? (
        <View style={{ marginTop: theme.space[5], gap: theme.space[2] }}>
          {state.canRemind ? (
            <>
              <Button
                label={remindButtonText(count)}
                variant="secondary"
                icon="notifications-outline"
                loading={sending}
                onPress={() => setConfirming(true)}
              />
              <AppText variant="caption" color="secondary">
                One push, or an email if push is off. Once a day per event.
                {autoPending ? ` Automatic reminder: ${shortWhen(autoRemindAt)}.` : ''}
              </AppText>
            </>
          ) : (
            <>
              <Button label={state.sentText} variant="secondary" icon="checkmark" disabled onPress={() => undefined} />
              <AppText variant="caption" color="secondary">
                {state.againText}
              </AppText>
            </>
          )}
          {error ? (
            <AppText variant="bodySmall" color="secondary">
              {error}
            </AppText>
          ) : null}
        </View>
      ) : null}

      <ActionMenu
        visible={confirming}
        title={`${remindButtonText(count)}?`}
        message={`They'll get a push, or an email if push is off: "Are you going? ${eventTitle}." You can remind once a day.`}
        options={[{ label: 'Send reminder', onPress: () => void send() }]}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}

function UnansweredRow({
  member,
  isMe,
  reminded,
  showDivider,
}: {
  member: GroupMember;
  isMe: boolean;
  reminded: boolean;
  showDivider: boolean;
}) {
  const theme = useTheme();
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
      <Avatar name={member.displayName} uri={member.avatarUrl} size="sm" />
      <AppText style={{ flex: 1 }}>
        {member.displayName}
        {isMe ? ' (you)' : ''}
      </AppText>
      {reminded ? (
        <AppText variant="bodySmall" color="secondary">
          Reminded
        </AppText>
      ) : null}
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
