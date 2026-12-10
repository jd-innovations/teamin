import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View, useWindowDimensions } from 'react-native';

import { AppText, Button, Card, ChipGrid, DataTable, Screen, Toggle, type DataColumn } from '@/components';
import {
  listNotificationLog,
  listNotificationSwitches,
  listSwitchChanges,
  setNotificationSwitch,
  type LogEntry,
} from '@/lib/adminMessages';
import { haptics } from '@/lib/haptics';
import { toLogRows, type LogRow } from '@/lib/notificationLog';
import { EVENT_LABEL, NOTIFICATION_GROUPS, isPaused, type NotificationType, type SwitchState } from '@/lib/notificationTypes';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const channelLabel = (c: 'push' | 'email') => (c === 'push' ? 'Push' : 'Email');

/**
 * Admin → Notifications (docs/notification-controls-design.md). Controls: switches that pause push or email for
 * everyone, per type or all at once (safety notices can't be paused). Log: every push and email of the last 90 days,
 * with who got it, what it said (never a chat message's text) and the result. Admins only.
 */
export default function AdminNotifications() {
  const theme = useTheme();
  const [tab, setTab] = useState<'controls' | 'log'>('controls');
  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Notifications
      </AppText>
      <View style={{ marginBottom: theme.space[4] }}>
        <ChipGrid
          options={[
            { value: 'controls', label: 'Controls' },
            { value: 'log', label: 'Log' },
          ]}
          value={tab}
          onChange={(v) => setTab(v as 'controls' | 'log')}
        />
      </View>
      {tab === 'controls' ? <Controls /> : <Log />}
    </Screen>
  );
}

// Controls ----------------------------------------------------------------------------------------------

function Controls() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= theme.layout.sidebarBreakpoint + theme.layout.contentMaxWidth / 2;
  const switches = useAsync(listNotificationSwitches);
  const changes = useAsync(() => listSwitchChanges(8));
  const log = useAsync(() => listNotificationLog(2000));
  const [local, setLocal] = useState<SwitchState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const state: SwitchState = local ?? switches.data ?? {};

  async function flip(key: string, channel: 'push' | 'email') {
    const current = state[key]?.[channel];
    if (typeof current !== 'boolean' || busy) return;
    haptics.selection();
    setBusy(`${key}.${channel}`);
    setSaveError(null);
    try {
      await setNotificationSwitch(key, channel, !current);
      setLocal({ ...state, [key]: { ...state[key], [channel]: !current } });
      void changes.refresh();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save. Try again.');
    } finally {
      setBusy(null);
    }
  }

  if (switches.isLoading) return <ActivityIndicator color={theme.color.icon.secondary} />;
  if (switches.error) {
    return (
      <Card style={{ gap: theme.space[3] }}>
        <AppText color="secondary">{switches.error}</AppText>
        <Button label="Try again" variant="secondary" onPress={() => void switches.refresh()} />
      </Card>
    );
  }

  const pushOff = state.all?.push === false;
  const emailOff = state.all?.email === false;
  const dayAgo = Date.now() - 86_400_000;
  const recent = (log.data ?? []).filter((r) => new Date(r.createdAt).getTime() > dayAgo);
  const count = (pred: (r: LogEntry) => boolean) => recent.filter(pred).length;

  const main = (
    <View style={{ flex: 2, gap: theme.space[4] }}>
      <AppText color="secondary">
        {"Turn push and email on or off for everyone. Members' own settings still apply on top. Every change is recorded in the Activity log."}
      </AppText>
      {pushOff || emailOff ? (
        <View
          style={{
            backgroundColor: theme.color.status.warning.background,
            borderRadius: theme.radius.lg,
            padding: theme.space[5],
            gap: theme.space[1],
          }}
        >
          <AppText variant="bodyStrong">
            {pushOff && emailOff ? 'All push and email are paused' : pushOff ? 'All push notifications are paused' : 'All email is paused'}
          </AppText>
          <AppText color="secondary">
            Nothing is queued: paused notices are logged as Paused and never sent later. Safety notices still go out.
          </AppText>
        </View>
      ) : null}
      <Card style={{ gap: theme.space[3] }}>
        <AppText variant="subheading">Everything</AppText>
        <SwitchLine
          label="All push"
          detail="Emergency stop for every push except safety notices"
          on={!pushOff}
          busy={busy === 'all.push'}
          onPress={() => void flip('all', 'push')}
        />
        <SwitchLine
          label="All email"
          detail="Emergency stop for every email except safety notices"
          on={!emailOff}
          busy={busy === 'all.email'}
          onPress={() => void flip('all', 'email')}
        />
      </Card>
      {saveError ? <AppText color="secondary">{saveError}</AppText> : null}
      {NOTIFICATION_GROUPS.map((group) => (
        <Card key={group.title} style={{ gap: theme.space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AppText variant="subheading" style={{ flex: 1 }}>
              {group.title}
            </AppText>
            <AppText variant="label" color="secondary" align="center" style={{ width: theme.space[11] }}>
              Push
            </AppText>
            <AppText variant="label" color="secondary" align="center" style={{ width: theme.space[11] }}>
              Email
            </AppText>
          </View>
          {group.types.map((type) => (
            <TypeRow key={type.key} type={type} state={state} busy={busy} onFlip={(ch) => void flip(type.key, ch)} />
          ))}
        </Card>
      ))}
      <AppText variant="caption" color="tertiary">
        Sign-in codes and password emails come from Supabase Auth and aren't controlled here.
      </AppText>
    </View>
  );

  const side = (
    <View style={{ flex: 1, gap: theme.space[4] }}>
      <Card style={{ gap: theme.space[1] }}>
        <AppText variant="subheading">Last 24 hours</AppText>
        {log.isLoading ? (
          <ActivityIndicator color={theme.color.icon.secondary} />
        ) : (
          <AppText color="secondary">
            {`${count((r) => r.channel === 'push' && r.status === 'sent')} push · ${count((r) => r.channel === 'email' && r.status === 'sent')} email · ${count((r) => r.status === 'failed')} failed · ${count((r) => r.status === 'paused')} paused`}
          </AppText>
        )}
      </Card>
      <Card style={{ gap: theme.space[2] }}>
        <AppText variant="subheading">Recent changes</AppText>
        {(changes.data ?? []).length === 0 ? (
          <AppText color="secondary">No switch changes yet.</AppText>
        ) : (
          (changes.data ?? []).map((c) => (
            <View key={`${c.id}.${c.channel}`}>
              <AppText>{`${c.key === 'all' ? 'All' : (EVENT_LABEL[c.key] ?? c.key)} · ${channelLabel(c.channel).toLowerCase()} turned ${c.on ? 'on' : 'off'}`}</AppText>
              <AppText variant="caption" color="secondary">{`${c.actorName ?? 'An admin'} · ${when(c.createdAt)}`}</AppText>
            </View>
          ))
        )}
      </Card>
    </View>
  );

  return wide ? (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[6] }}>
      {main}
      {side}
    </View>
  ) : (
    <View style={{ gap: theme.space[4] }}>
      {side}
      {main}
    </View>
  );
}

function SwitchLine({ label, detail, on, busy, onPress }: { label: string; detail: string; on: boolean; busy: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: busy }}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={busy}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">{label}</AppText>
        <AppText variant="bodySmall" color="secondary">
          {detail}
        </AppText>
      </View>
      <Toggle on={on} />
    </Pressable>
  );
}

function TypeRow({ type, state, busy, onFlip }: { type: NotificationType; state: SwitchState; busy: string | null; onFlip: (c: 'push' | 'email') => void }) {
  const theme = useTheme();
  const paused = isPaused(state, type, 'push') || isPaused(state, type, 'email');
  const cell = (channel: 'push' | 'email') => {
    if (!type[channel]) {
      return (
        <AppText color="tertiary" align="center">
          —
        </AppText>
      );
    }
    if (type.locked) return <Ionicons name="lock-closed" size={theme.space[4]} color={theme.color.icon.secondary} accessibilityLabel="Always on" />;
    const on = state[type.key]?.[channel] !== false;
    return (
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: on, disabled: busy !== null }}
        accessibilityLabel={`${type.label} ${channel}`}
        onPress={() => onFlip(channel)}
        disabled={busy !== null}
      >
        <Toggle on={on} />
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: theme.space[3], borderTopWidth: theme.borderWidth.hairline, borderTopColor: theme.color.border.subtle }}>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2], flexWrap: 'wrap' }}>
          <AppText variant="bodyStrong">{type.label}</AppText>
          {type.locked ? <Tag text="Always on" /> : null}
          {paused ? <Tag text="Paused" tone="warning" /> : null}
        </View>
        <AppText variant="bodySmall" color="secondary">
          {type.description}
        </AppText>
      </View>
      <View style={{ width: theme.space[11], alignItems: 'center' }}>{cell('push')}</View>
      <View style={{ width: theme.space[11], alignItems: 'center' }}>{cell('email')}</View>
    </View>
  );
}

function Tag({ text, tone }: { text: string; tone?: 'warning' }) {
  const theme = useTheme();
  const background = tone === 'warning' ? theme.color.status.warning.background : theme.color.surface.sunken;
  return (
    <View style={{ backgroundColor: background, borderRadius: theme.radius.full, paddingHorizontal: theme.space[3], paddingVertical: theme.space[1] }}>
      <AppText variant="caption" color={tone === 'warning' ? 'primary' : 'secondary'}>
        {text}
      </AppText>
    </View>
  );
}

// Log ---------------------------------------------------------------------------------------------------

const LOG_COLUMNS: DataColumn<LogRow>[] = [
  { key: 'time', label: 'When', value: (r) => when(r.createdAt), sortValue: (r) => r.createdAt, flex: 1.1 },
  { key: 'type', label: 'Type', value: (r) => r.type, flex: 1.3 },
  { key: 'to', label: 'To', value: (r) => r.to, flex: 1.3 },
  { key: 'said', label: 'What it said', value: (r) => r.said, flex: 2.6 },
  { key: 'result', label: 'Result', value: (r) => r.result, flex: 1.3 },
];

type LogFilter = 'all' | 'push' | 'email' | 'failed' | 'paused';

function Log() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(() => listNotificationLog(3000));
  const [filter, setFilter] = useState<LogFilter>('all');
  const all = useMemo(() => toLogRows(data ?? []), [data]);
  const rows = useMemo(
    () =>
      all.filter((r) =>
        filter === 'all' ? true : filter === 'push' || filter === 'email' ? r.channels.has(filter) : r.statuses.has(filter),
      ),
    [all, filter],
  );

  return (
    <View style={{ gap: theme.space[4] }}>
      <AppText color="secondary">
        Every push and email in the last 90 days: who got it, what it said and what happened. Chat messages show who wrote, never the message.
      </AppText>
      <ChipGrid
        options={[
          { value: 'all', label: 'All' },
          { value: 'push', label: 'Push' },
          { value: 'email', label: 'Email' },
          { value: 'failed', label: 'Failed' },
          { value: 'paused', label: 'Paused' },
        ]}
        value={filter}
        onChange={(v) => setFilter(v as LogFilter)}
      />
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card style={{ gap: theme.space[3] }}>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={() => void refresh()} />
        </Card>
      ) : (
        <DataTable
          rows={rows}
          columns={LOG_COLUMNS}
          rowKey={(r) => r.key}
          csvName="teamin-notification-log"
          searchPlaceholder="Search by person, team, type or text"
          emptyText="Nothing sent yet."
        />
      )}
    </View>
  );
}
