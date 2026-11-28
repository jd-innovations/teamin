import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, ChipGrid, DateTimeField, Screen, Sheet, TextField } from '@/components';
import { listGroups } from '@/lib/admin';
import {
  BODY_MAX,
  broadcastErrorText,
  cancelBroadcast,
  countAudience,
  getMailingAddress,
  isInAppLink,
  listBroadcasts,
  saveBroadcast,
  scheduleBroadcast,
  sendBroadcastNow,
  sendBroadcastTest,
  setMailingAddress,
  TITLE_MAX,
  type Audience,
  type AudienceCount,
  type Broadcast,
  type BroadcastChannels,
  type BroadcastDraft,
  type BroadcastKind,
} from '@/lib/adminMessages';
import { haptics } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

type AudienceType = Audience['type'];

const KINDS: { value: BroadcastKind; label: string }[] = [
  { value: 'announcement', label: 'Announcement: account and service news' },
  { value: 'promotion', label: 'Promotion: offers, partners (opted-in only)' },
];
const CHANNELS: { value: BroadcastChannels; label: string }[] = [
  { value: 'push_email', label: 'Push, email if push can’t reach them' },
  { value: 'push', label: 'Push only' },
  { value: 'email', label: 'Email only' },
];
const AUDIENCES: { value: AudienceType; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'ios', label: 'iPhone users' },
  { value: 'web', label: 'Web-only users' },
  { value: 'group', label: 'One group' },
  { value: 'active_days', label: 'Active recently' },
  { value: 'inactive_days', label: 'Inactive for a while' },
  { value: 'new_days', label: 'New members' },
];

const STATUS_LABEL: Record<Broadcast['status'], string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  queued: 'Queued',
  sending: 'Sending',
  sent: 'Sent',
  cancelled: 'Stopped',
  failed: 'Failed',
};

const EMPTY: BroadcastDraft = { kind: 'announcement', channels: 'push_email', audience: { type: 'all' }, title: '', body: '', link: null };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Broadcasts (docs/messages-design.md): write once, send by push and/or email to an audience, now or later.
 * Promotions only reach people who turned on Offers and news, and promotional email needs the mailing address.
 */
export default function AdminBroadcasts() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listBroadcasts);
  const [editing, setEditing] = useState<{ id?: string; draft: BroadcastDraft } | null>(null);

  return (
    <Screen background="secondary">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.space[2], gap: theme.space[3] }}>
        <AppText variant="title">Broadcasts</AppText>
        <Button label="New broadcast" icon="add" size="sm" onPress={() => setEditing({ draft: EMPTY })} />
      </View>
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        Announcements reach everyone in the audience (respecting their push and email settings). Promotions reach only people who turned on
        Offers and news, with an unsubscribe link in every email.
      </AppText>

      <MailingAddressCard />

      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card style={{ gap: theme.space[3] }}>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={() => void refresh()} />
        </Card>
      ) : (data ?? []).length === 0 ? (
        <Card>
          <AppText color="secondary">No broadcasts yet.</AppText>
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {(data ?? []).map((b) => (
            <BroadcastRow
              key={b.id}
              item={b}
              onEdit={() => setEditing({ id: b.id, draft: { kind: b.kind, channels: b.channels, audience: b.audience, title: b.title, body: b.body, link: b.link } })}
              onDuplicate={() => setEditing({ draft: { kind: b.kind, channels: b.channels, audience: b.audience, title: b.title, body: b.body, link: b.link } })}
              onChanged={refresh}
            />
          ))}
        </View>
      )}

      <Sheet visible={editing !== null} onClose={() => setEditing(null)}>
        {editing ? (
          <Composer
            id={editing.id}
            initial={editing.draft}
            onDone={async () => {
              setEditing(null);
              await refresh();
            }}
            onCancel={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

function BroadcastRow({ item, onEdit, onDuplicate, onChanged }: { item: Broadcast; onEdit: () => void; onDuplicate: () => void; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = item.status === 'queued' || item.status === 'sending' || item.status === 'scheduled';

  async function stop() {
    setBusy(true);
    setError(null);
    try {
      await cancelBroadcast(item.id);
      await onChanged();
    } catch (e) {
      setError(broadcastErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: theme.space[2] }}>
      <AppText variant="label" color="secondary">
        {`${STATUS_LABEL[item.status].toUpperCase()} · ${item.kind === 'promotion' ? 'PROMOTION' : 'ANNOUNCEMENT'} · ${(item.scheduledAt && item.status === 'scheduled' ? `FOR ${when(item.scheduledAt)}` : when(item.finishedAt ?? item.createdAt)).toUpperCase()}`}
      </AppText>
      <AppText variant="bodyStrong">{item.title}</AppText>
      <AppText color="secondary" numberOfLines={2}>
        {item.body}
      </AppText>
      {item.status === 'sent' || item.status === 'cancelled' || item.status === 'failed' ? (
        <AppText variant="bodySmall" color="secondary">
          {`${item.recipients} in audience · ${item.pushSent} pushes${item.pushFailed ? ` (${item.pushFailed} failed)` : ''} · ${item.emailSent} emails${item.emailFailed ? ` (${item.emailFailed} failed)` : ''}`}
        </AppText>
      ) : null}
      {item.lastError ? <AppText variant="bodySmall">{item.lastError}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
        {item.status === 'draft' || item.status === 'scheduled' ? <Button label="Edit" variant="secondary" size="sm" onPress={onEdit} /> : null}
        <Button label="Duplicate" variant="ghost" size="sm" onPress={onDuplicate} />
        {live ? <Button label={item.status === 'scheduled' ? 'Unschedule' : 'Stop sending'} variant="destructive" size="sm" loading={busy} onPress={() => void stop()} /> : null}
      </View>
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
    </Card>
  );
}

function Composer({ id, initial, onDone, onCancel }: { id?: string; initial: BroadcastDraft; onDone: () => Promise<void>; onCancel: () => void }) {
  const theme = useTheme();
  const groups = useAsync(listGroups);
  const [draft, setDraft] = useState<BroadcastDraft>(initial);
  const [savedId, setSavedId] = useState<string | undefined>(id);
  const [count, setCount] = useState<AudienceCount | null>(null);
  const [days, setDays] = useState(String('days' in initial.audience ? initial.audience.days : 30));
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const audienceType = draft.audience.type;
  const audience: Audience | null = useMemo(() => {
    if (audienceType === 'group') return 'group_id' in draft.audience && draft.audience.group_id ? draft.audience : null;
    if (audienceType === 'active_days' || audienceType === 'inactive_days' || audienceType === 'new_days') {
      const n = Number(days);
      return Number.isInteger(n) && n >= 1 && n <= 365 ? { type: audienceType, days: n } : null;
    }
    return { type: audienceType } as Audience;
  }, [audienceType, draft.audience, days]);

  useEffect(() => {
    setCount(null);
    if (!audience) return;
    let active = true;
    const t = setTimeout(() => {
      countAudience(draft.kind, audience)
        .then((c) => active && setCount(c))
        .catch(() => undefined);
    }, 300);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [draft.kind, audience]);

  const linkOk = !draft.link || isInAppLink(draft.link.trim());
  const valid = !!audience && draft.title.trim().length > 0 && draft.body.trim().length > 0 && linkOk;
  const set = (patch: Partial<BroadcastDraft>) => setDraft((d) => ({ ...d, ...patch }));

  async function persist(): Promise<string> {
    const saved = await saveBroadcast({ ...draft, audience: audience! }, savedId);
    setSavedId(saved.id);
    return saved.id;
  }

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      haptics.error();
      setError(broadcastErrorText(e));
    } finally {
      setBusy(null);
    }
  }

  const reach =
    count === null
      ? 'Counting…'
      : draft.channels === 'push'
        ? `${count.people} people · ${count.pushReachable} can get push`
        : draft.channels === 'email'
          ? `${count.people} people · ${count.emailReachable} can get email`
          : `${count.people} people · ${count.pushReachable} by push, the rest by email where possible`;

  return (
    <View style={{ gap: theme.space[4] }}>
      <AppText variant="heading">{savedId ? 'Edit broadcast' : 'New broadcast'}</AppText>

      <ChipGrid options={KINDS} value={draft.kind} onChange={(v) => set({ kind: v as BroadcastKind })} />
      <ChipGrid options={CHANNELS} value={draft.channels} onChange={(v) => set({ channels: v as BroadcastChannels })} />

      <AppText variant="label" color="secondary">
        AUDIENCE
      </AppText>
      <ChipGrid
        options={AUDIENCES}
        value={audienceType}
        onChange={(v) => set({ audience: (v === 'group' ? { type: 'group', group_id: '' } : v.endsWith('_days') ? { type: v, days: Number(days) || 30 } : { type: v }) as Audience })}
      />
      {audienceType === 'group' ? (
        groups.data ? (
          <ChipGrid
            options={groups.data.map((g) => ({ value: g.id, label: g.name }))}
            value={'group_id' in draft.audience ? draft.audience.group_id : ''}
            onChange={(v) => set({ audience: { type: 'group', group_id: v } })}
          />
        ) : (
          <ActivityIndicator color={theme.color.icon.secondary} />
        )
      ) : null}
      {audienceType.endsWith('_days') ? (
        <TextField
          label={audienceType === 'active_days' ? 'Signed in within the last … days' : audienceType === 'inactive_days' ? 'Not signed in for … days' : 'Joined in the last … days'}
          value={days}
          onChangeText={(t) => setDays(t.replace(/\D/g, '').slice(0, 3))}
          keyboardType="number-pad"
        />
      ) : null}
      <AppText variant="bodySmall" color="secondary">
        {audience ? reach : 'Finish the audience to see how many people it reaches.'}
      </AppText>

      <TextField label="Title" value={draft.title} onChangeText={(t) => set({ title: t })} maxLength={TITLE_MAX} hint={`${draft.title.length}/${TITLE_MAX}`} />
      <TextField label="Message" value={draft.body} onChangeText={(t) => set({ body: t })} maxLength={BODY_MAX} multiline hint={`${draft.body.length}/${BODY_MAX}. Push shows about the first 170 characters.`} />
      <TextField
        label="Opens (optional)"
        placeholder="/schedule"
        value={draft.link ?? ''}
        onChangeText={(t) => set({ link: t || null })}
        autoCapitalize="none"
        autoCorrect={false}
        error={linkOk ? undefined : 'Use a TeamIn page path starting with /, like /schedule or /listings.'}
      />

      <Card style={{ gap: theme.space[1] }}>
        <AppText variant="label" color="secondary">
          PREVIEW
        </AppText>
        <View style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'flex-start' }}>
          <Ionicons name="notifications-outline" size={theme.space[6]} color={theme.color.icon.secondary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">{draft.title || 'Title'}</AppText>
            <AppText color="secondary" numberOfLines={3}>
              {draft.body || 'Your message'}
            </AppText>
          </View>
        </View>
        {draft.kind === 'promotion' ? (
          <AppText variant="caption" color="tertiary">
            Emails end with an unsubscribe link and the mailing address.
          </AppText>
        ) : null}
      </Card>

      <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
        <Button
          label="Save draft"
          variant="secondary"
          size="sm"
          loading={busy === 'save'}
          disabled={!valid}
          onPress={() =>
            void run('save', async () => {
              await persist();
              setNotice('Saved.');
            })
          }
        />
        <Button
          label="Send a test to me"
          variant="secondary"
          size="sm"
          loading={busy === 'test'}
          disabled={!valid}
          onPress={() =>
            void run('test', async () => {
              await sendBroadcastTest(await persist());
              setNotice('Test sent to you. Check your phone or inbox.');
            })
          }
        />
      </View>

      <AppText variant="label" color="secondary">
        SCHEDULE (OPTIONAL)
      </AppText>
      <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
        <DateTimeField label="Date" mode="date" value={date} onChange={setDate} style={{ flex: 1 }} />
        <DateTimeField label="Time" mode="time" value={time} onChange={setTime} style={{ flex: 1 }} />
      </View>
      <Button
        label="Schedule"
        variant="secondary"
        size="sm"
        loading={busy === 'schedule'}
        disabled={!valid || !date}
        onPress={() =>
          void run('schedule', async () => {
            const at = new Date(`${date}T${time || '09:00'}`);
            await scheduleBroadcast(await persist(), at);
            haptics.success();
            await onDone();
          })
        }
      />

      {confirming ? (
        <Card style={{ gap: theme.space[3] }}>
          <AppText variant="bodyStrong">{`Send now to ${count?.people ?? 'the audience'}?`}</AppText>
          <AppText variant="bodySmall" color="secondary">
            It starts right away. You can stop it from the list while it's sending.
          </AppText>
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button
              label="Yes, send now"
              size="sm"
              loading={busy === 'send'}
              onPress={() =>
                void run('send', async () => {
                  await sendBroadcastNow(await persist());
                  haptics.success();
                  await onDone();
                })
              }
            />
            <Button label="Not yet" variant="ghost" size="sm" onPress={() => setConfirming(false)} />
          </View>
        </Card>
      ) : (
        <Button label="Send now…" disabled={!valid} onPress={() => setConfirming(true)} />
      )}

      {notice ? <AppText variant="bodySmall">{notice}</AppText> : null}
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      <Button label="Close" variant="ghost" onPress={onCancel} />
    </View>
  );
}

/** The postal address US law requires in promotional email. Admin-only; stored in the database, not the code. */
function MailingAddressCard() {
  const theme = useTheme();
  const { user } = useSession();
  const current = useAsync(getMailingAddress);
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const shown = value ?? current.data ?? '';

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      await setMailingAddress(shown, user.id);
      await current.refresh();
      setValue(null);
      setNotice('Saved.');
    } catch {
      setNotice("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: theme.space[3], marginBottom: theme.space[5] }}>
      <AppText variant="heading">Mailing address for promotions</AppText>
      <AppText color="secondary">
        US law (CAN-SPAM) requires a full postal address at the bottom of every promotional email. A PO box or virtual mailbox works and keeps
        a home address private. Promotional email can't be sent until this is filled in. Only admins can see it.
      </AppText>
      <TextField label="Address" value={shown} onChangeText={setValue} maxLength={300} multiline />
      <Button label="Save address" variant="secondary" size="sm" loading={busy} disabled={value === null} onPress={() => void save()} />
      {notice ? <AppText variant="bodySmall">{notice}</AppText> : null}
    </Card>
  );
}
