import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { AppText, Button, Card, ChipGrid, Sheet } from '@/components';
import { deleteGroup, removeAnnouncement, removeEvent, removeGroupFile, removeMessage, setDirectoryHidden, setListingStatus } from '@/lib/admin';
import {
  assignReport,
  banWithMessage,
  dueLabel,
  listSafetyQueue,
  resolveSafetyItem,
  SANCTION_MESSAGES,
  suspendUser,
  type SafetyItem,
  type SafetyTarget,
} from '@/lib/adminSafety';
import { sizedImageUrl } from '@/lib/imageSize';
import { listingImageUrl } from '@/lib/listings';
import { REPORT_CATEGORY_LABEL } from '@/lib/reports';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

type Filter = 'open' | 'mine' | 'unassigned' | 'all';
type ActionKey = 'remove' | 'suspend1' | 'suspend7' | 'suspend30' | 'ban' | 'hide' | 'dismiss';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'mine', label: 'Assigned to me' },
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'all', label: 'All, including resolved' },
];

const TARGET_LABEL: Record<SafetyTarget, string> = {
  message: 'Message',
  listing: 'Listing',
  user: 'Member',
  group: 'Group',
  event: 'Event',
  announcement: 'Announcement',
  group_file: 'Group file',
};

const DAY = 86_400_000;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Safety queue (docs/safety-center-design.md): every report in one list, oldest due first, with the evidence
 * captured when it was filed and the history of both people. Keyboard: J/K move, A assign, D dismiss,
 * R remove, S suspend 7 days, B ban (R/S/B ask for Enter to confirm).
 */
export default function SafetyQueue() {
  const theme = useTheme();
  const { user } = useSession();
  const { width } = useWindowDimensions();
  const wide = width >= theme.layout.sidebarBreakpoint + theme.space[11] * 4;
  const [filter, setFilter] = useState<Filter>('open');
  const [items, setItems] = useState<SafetyItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<ActionKey | null>(null);
  const [busy, setBusy] = useState<ActionKey | 'assign' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    try {
      setItems(await listSafetyQueue(filter === 'all'));
      setLoadError(null);
    } catch {
      setLoadError("Couldn't load the queue. Refresh the page.");
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  // Due times count down; refresh the labels every minute.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const visible = useMemo(() => {
    const all = items ?? [];
    if (filter === 'mine') return all.filter((i) => i.status === 'open' && i.assignedTo === user.id);
    if (filter === 'unassigned') return all.filter((i) => i.status === 'open' && !i.assignedTo);
    return all;
  }, [items, filter, user.id]);

  const selected = visible.find((i) => i.reportId === selectedId) ?? null;
  const open = (items ?? []).filter((i) => i.status === 'open');
  const overdue = open.filter((i) => new Date(i.dueAt).getTime() < now).length;
  const isAdmin = user.role === 'admin';

  const move = useCallback(
    (step: number) => {
      if (visible.length === 0) return;
      const idx = visible.findIndex((i) => i.reportId === selectedId);
      const next = visible[Math.min(visible.length - 1, Math.max(0, idx + step))] ?? visible[0];
      setSelectedId(next!.reportId);
      setPending(null);
      setActionError(null);
    },
    [visible, selectedId],
  );

  const run = useCallback(
    async (key: ActionKey | 'assign', action: () => Promise<void>) => {
      if (!selected) return;
      setBusy(key);
      setActionError(null);
      setPending(null);
      const idx = visible.findIndex((i) => i.reportId === selected.reportId);
      try {
        await action();
        await load();
        // Keep your place: select the next report in the list.
        if (key !== 'assign') setSelectedId(visible[idx + 1]?.reportId ?? visible[idx - 1]?.reportId ?? null);
      } catch {
        setActionError("That didn't work. Refresh and try again.");
      } finally {
        setBusy(null);
      }
    },
    [selected, visible, load],
  );

  const toggleAssign = useCallback(() => {
    if (!selected) return;
    void run('assign', () => assignReport(selected, selected.assignedTo === user.id ? null : user.id));
  }, [selected, run, user.id]);

  const act = useCallback(
    (key: ActionKey) => {
      if (!selected) return;
      const resolve = (status: 'actioned' | 'dismissed') => resolveSafetyItem(selected, status, user.id);
      const person = selected.reportedUserId;
      const message = SANCTION_MESSAGES[selected.category];
      const suspend = (days: number) => async () => {
        await suspendUser(person!, new Date(Date.now() + days * DAY), message);
        await resolve('actioned');
      };
      const plans: Record<ActionKey, () => Promise<void>> = {
        remove: async () => {
          await removeTarget(selected, isAdmin);
          await resolve('actioned');
        },
        suspend1: suspend(1),
        suspend7: suspend(7),
        suspend30: suspend(30),
        ban: async () => {
          await banWithMessage(person!, `Report: ${REPORT_CATEGORY_LABEL[selected.category]}`, message);
          await resolve('actioned');
        },
        hide: async () => {
          // The hidden person sees this reason, so never echo the reporter's words.
          await setDirectoryHidden(person!, true, 'Reported by members and reviewed by a moderator');
          await resolve('actioned');
        },
        dismiss: () => resolve('dismissed'),
      };
      void run(key, plans[key]);
    },
    [selected, user.id, isAdmin, run],
  );

  // Keyboard shortcuts (web).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'j') move(1);
      else if (k === 'k') move(-1);
      else if (!selected || selected.status !== 'open') return;
      else if (k === 'a') toggleAssign();
      else if (k === 'd') act('dismiss');
      else if (k === 'r' && canRemove(selected, isAdmin)) setPending('remove');
      else if (k === 's' && canSanction(selected, isAdmin)) setPending('suspend7');
      else if (k === 'b' && canSanction(selected, isAdmin)) setPending('ban');
      else if (k === 'enter' && pending) act(pending);
      else if (k === 'escape') setPending(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, act, toggleAssign, selected, pending, isAdmin]);

  const detail = selected ? (
    <ReportDetail
      item={selected}
      now={now}
      isAdmin={isAdmin}
      myId={user.id}
      pending={pending}
      busy={busy}
      error={actionError}
      onAssign={toggleAssign}
      onAsk={setPending}
      onConfirm={act}
    />
  ) : null;

  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: theme.space[5], gap: theme.space[4] }}>
        <View style={{ gap: theme.space[1] }}>
          <AppText variant="title">Report queue</AppText>
          <AppText color="secondary">{`${open.length} open · ${overdue} overdue · reports are due 24 hours after they're filed`}</AppText>
        </View>
        <ChipGrid options={FILTERS} value={filter} onChange={(v) => setFilter(v as Filter)} />
        <AppText variant="caption" color="tertiary">
          Keyboard: J / K to move, A assign, D dismiss, R remove, S suspend 7 days, B ban (then Enter to confirm).
        </AppText>

        {loadError ? (
          <AppText>{loadError}</AppText>
        ) : items === null ? (
          <ActivityIndicator color={theme.color.icon.secondary} />
        ) : visible.length === 0 ? (
          <Card>
            <AppText color="secondary">{filter === 'open' ? 'Nothing waiting. The queue is clear.' : 'Nothing here.'}</AppText>
          </Card>
        ) : (
          <Card padded={false}>
            {visible.map((i, idx) => (
              <QueueRow
                key={i.reportId}
                item={i}
                now={now}
                selected={i.reportId === selectedId}
                last={idx === visible.length - 1}
                onPress={() => {
                  setSelectedId(i.reportId);
                  setPending(null);
                  setActionError(null);
                }}
              />
            ))}
          </Card>
        )}
      </ScrollView>

      {wide ? (
        <ScrollView
          style={{ flex: 1.3, borderLeftWidth: theme.borderWidth.thin, borderLeftColor: theme.color.border.subtle }}
          contentContainerStyle={{ padding: theme.space[5] }}
        >
          {detail ?? (
            <AppText color="tertiary" align="center" style={{ marginTop: theme.space[8] }}>
              Select a report, or press J.
            </AppText>
          )}
        </ScrollView>
      ) : (
        <Sheet visible={selected !== null} onClose={() => setSelectedId(null)}>
          {detail}
          <Button label="Close" variant="ghost" onPress={() => setSelectedId(null)} />
        </Sheet>
      )}
    </View>
  );
}

function QueueRow({ item, now, selected, last, onPress }: { item: SafetyItem; now: number; selected: boolean; last: boolean; onPress: () => void }) {
  const theme = useTheme();
  const due = dueLabel(item.dueAt, now);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[3],
        borderBottomWidth: last ? 0 : theme.borderWidth.thin,
        borderBottomColor: theme.color.border.subtle,
        backgroundColor: selected || pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
      })}
    >
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {`${item.category === 'child_safety' ? 'URGENT · ' : ''}${REPORT_CATEGORY_LABEL[item.category]} · ${TARGET_LABEL[item.targetType]}`}
        </AppText>
        <AppText variant="caption" color="secondary" numberOfLines={1}>
          {`${item.reportedUserName ?? 'Unknown'}${item.receivedTotal > 1 ? ` · ${item.receivedTotal} reports` : ''}${item.assigneeName ? ` · ${item.assigneeName}` : ''}`}
        </AppText>
      </View>
      {item.status === 'open' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
          {due.overdue ? <Ionicons name="alert-circle" size={theme.space[4]} color={theme.color.icon.primary} /> : null}
          <AppText variant={due.overdue ? 'label' : 'caption'} color={due.overdue ? 'primary' : 'tertiary'}>
            {due.text}
          </AppText>
        </View>
      ) : (
        <AppText variant="caption" color="tertiary">
          {item.status === 'actioned' ? 'Actioned' : 'Dismissed'}
        </AppText>
      )}
    </Pressable>
  );
}

const canRemove = (i: SafetyItem, isAdmin: boolean) =>
  i.targetType !== 'user' && (isAdmin || (i.targetType !== 'group' && i.targetType !== 'group_file'));
const canSanction = (i: SafetyItem, isAdmin: boolean) =>
  !!i.reportedUserId && !i.reportedBannedAt && (isAdmin || i.reportedRole === 'member' || i.reportedRole === null);

async function removeTarget(i: SafetyItem, isAdmin: boolean): Promise<void> {
  if (i.targetType === 'message' && i.messageId) return removeMessage(i.messageId);
  if (i.targetType === 'listing' && i.listingId) return setListingStatus(i.listingId, 'removed');
  if (i.targetType === 'event' && i.eventId) return removeEvent(i.eventId);
  if (i.targetType === 'announcement' && i.announcementId) return removeAnnouncement(i.announcementId);
  if (i.targetType === 'group_file' && i.fileId && isAdmin) return removeGroupFile(i.fileId, i.filePath);
  if (i.targetType === 'group' && i.groupId && isAdmin) return deleteGroup(i.groupId);
  throw new Error('nothing_to_remove');
}

const REMOVE_LABEL: Partial<Record<SafetyTarget, string>> = {
  message: 'Remove message',
  listing: 'Remove listing',
  event: 'Remove event',
  announcement: 'Remove announcement',
  group_file: 'Remove file',
  group: 'Delete group',
};

const CONFIRM_LABEL: Record<ActionKey, string> = {
  remove: 'Remove it',
  suspend1: 'Suspend for 1 day',
  suspend7: 'Suspend for 7 days',
  suspend30: 'Suspend for 30 days',
  ban: 'Ban permanently',
  hide: 'Hide from directory',
  dismiss: 'Dismiss',
};

function ReportDetail({
  item,
  now,
  isAdmin,
  myId,
  pending,
  busy,
  error,
  onAssign,
  onAsk,
  onConfirm,
}: {
  item: SafetyItem;
  now: number;
  isAdmin: boolean;
  myId: string;
  pending: ActionKey | null;
  busy: ActionKey | 'assign' | null;
  error: string | null;
  onAssign: () => void;
  onAsk: (k: ActionKey | null) => void;
  onConfirm: (k: ActionKey) => void;
}) {
  const theme = useTheme();
  const due = dueLabel(item.dueAt, now);
  const open = item.status === 'open';
  const sanctionable = canSanction(item, isAdmin);
  const sanction = pending === 'ban' || pending?.startsWith('suspend');

  return (
    <View style={{ gap: theme.space[4] }}>
      <View style={{ gap: theme.space[1] }}>
        <AppText variant="label" color="secondary">
          {`${TARGET_LABEL[item.targetType].toUpperCase()} · FILED ${when(item.reportedAt).toUpperCase()}`}
        </AppText>
        <AppText variant="heading">{REPORT_CATEGORY_LABEL[item.category]}</AppText>
        <AppText color={due.overdue && open ? 'primary' : 'secondary'}>
          {open ? due.text : `${item.status === 'actioned' ? 'Actioned' : 'Dismissed'}${item.resolvedAt ? ` ${when(item.resolvedAt)}` : ''}`}
        </AppText>
        {item.reason !== REPORT_CATEGORY_LABEL[item.category] ? <AppText>{`“${item.reason}”`}</AppText> : null}
      </View>

      <Card style={{ gap: theme.space[2] }}>
        <AppText variant="label" color="secondary">
          WHAT WAS REPORTED (SAVED WHEN FILED)
        </AppText>
        <Evidence item={item} />
      </Card>

      <View style={{ flexDirection: 'row', gap: theme.space[3], flexWrap: 'wrap' }}>
        <Card style={{ flex: 1, minWidth: theme.space[11] * 3, gap: theme.space[1] }}>
          <AppText variant="label" color="secondary">
            REPORTED PERSON
          </AppText>
          <AppText variant="bodyStrong">{item.reportedUserName ?? 'Unknown'}</AppText>
          <AppText variant="bodySmall" color="secondary">
            {`${item.receivedTotal} report${item.receivedTotal === 1 ? '' : 's'} received · ${item.receivedActioned} actioned`}
          </AppText>
          {item.reportedBannedAt ? <AppText variant="bodySmall">Banned</AppText> : null}
          {item.reportedSuspendedUntil && new Date(item.reportedSuspendedUntil).getTime() > now ? (
            <AppText variant="bodySmall">{`Suspended until ${when(item.reportedSuspendedUntil)}`}</AppText>
          ) : null}
          {item.reportedRole && item.reportedRole !== 'member' ? <AppText variant="bodySmall">{`Staff: ${item.reportedRole}`}</AppText> : null}
        </Card>
        <Card style={{ flex: 1, minWidth: theme.space[11] * 3, gap: theme.space[1] }}>
          <AppText variant="label" color="secondary">
            REPORTER
          </AppText>
          <AppText variant="bodyStrong">{item.reporterName ?? 'Unknown'}</AppText>
          <AppText variant="bodySmall" color="secondary">
            {`${item.reporterFiled} report${item.reporterFiled === 1 ? '' : 's'} filed · ${item.reporterDismissed} dismissed`}
          </AppText>
        </Card>
      </View>

      {open ? (
        <View style={{ gap: theme.space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2], flexWrap: 'wrap' }}>
            <Button
              label={item.assignedTo === myId ? 'Unassign me' : item.assignedTo ? `Take over from ${item.assigneeName ?? 'someone'}` : 'Assign to me'}
              variant="secondary"
              size="sm"
              loading={busy === 'assign'}
              onPress={onAssign}
            />
            <Button label="Dismiss" variant="ghost" size="sm" loading={busy === 'dismiss'} onPress={() => onConfirm('dismiss')} />
          </View>

          <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
            {canRemove(item, isAdmin) && REMOVE_LABEL[item.targetType] ? (
              <Button label={REMOVE_LABEL[item.targetType]!} variant="secondary" size="sm" onPress={() => onAsk('remove')} />
            ) : null}
            {item.targetType === 'user' && item.reportedUserId ? <Button label="Hide from directory" variant="secondary" size="sm" onPress={() => onAsk('hide')} /> : null}
            {sanctionable ? (
              <>
                <Button label="Suspend 1 day" variant="secondary" size="sm" onPress={() => onAsk('suspend1')} />
                <Button label="Suspend 7 days" variant="secondary" size="sm" onPress={() => onAsk('suspend7')} />
                <Button label="Suspend 30 days" variant="secondary" size="sm" onPress={() => onAsk('suspend30')} />
                <Button label="Ban" variant="destructive" size="sm" onPress={() => onAsk('ban')} />
              </>
            ) : null}
          </View>

          {pending ? (
            <Card style={{ gap: theme.space[3] }}>
              <AppText variant="bodyStrong">{`${CONFIRM_LABEL[pending]}?`}</AppText>
              <AppText variant="bodySmall" color="secondary">
                {sanction
                  ? `${item.reportedUserName ?? 'They'} will see: “${SANCTION_MESSAGES[item.category]}” and can appeal once. The report is marked actioned.`
                  : 'The report is marked actioned.'}
              </AppText>
              <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                <Button
                  label={`${CONFIRM_LABEL[pending]} (Enter)`}
                  variant={pending === 'ban' ? 'destructive' : 'primary'}
                  size="sm"
                  loading={busy === pending}
                  onPress={() => onConfirm(pending)}
                />
                <Button label="Cancel (Esc)" variant="ghost" size="sm" onPress={() => onAsk(null)} />
              </View>
            </Card>
          ) : null}
          {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        </View>
      ) : null}
    </View>
  );
}

/** The snapshot taken when the report was filed. */
function Evidence({ item }: { item: SafetyItem }) {
  const theme = useTheme();
  const e = item.evidence;
  if (!e) {
    return (
      <AppText variant="bodySmall" color="tertiary">
        No snapshot (filed before evidence was saved).
      </AppText>
    );
  }
  const text = (k: string) => (typeof e[k] === 'string' && (e[k] as string).trim() ? (e[k] as string) : null);
  const photos = Array.isArray(e.photo_paths) ? (e.photo_paths as string[]).slice(0, 4) : [];
  const lines: [string, string | null][] = [
    ['From', text('sender_name') ?? text('person_name')],
    ['Title', text('title')],
    ['Name', text('name')],
    ['Message', text('body')],
    ['Description', text('description')],
    ['Notes', text('notes')],
    ['Place', text('place')],
  ];
  return (
    <View style={{ gap: theme.space[2] }}>
      {lines
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <View key={k}>
            <AppText variant="caption" color="tertiary">
              {k}
            </AppText>
            <AppText selectable>{v}</AppText>
          </View>
        ))}
      {e.kind === 'image' ? (
        <AppText variant="bodySmall" color="secondary">
          A chat photo (private; open the chat to view).
        </AppText>
      ) : null}
      {photos.length ? (
        <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
          {photos.map((p) => (
            <Image
              key={p}
              source={{ uri: sizedImageUrl(listingImageUrl(p), 'thumb') }}
              style={{ width: theme.space[11] * 1.5, height: theme.space[11] * 1.5, borderRadius: theme.radius.md, backgroundColor: theme.color.surface.sunken }}
              contentFit="cover"
              accessibilityLabel="Listing photo"
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
