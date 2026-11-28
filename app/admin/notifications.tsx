import React, { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, ChipGrid, DataTable, Screen, type DataColumn } from '@/components';
import { listNotificationLog, type LogEntry } from '@/lib/adminMessages';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

const EVENT_LABEL: Record<string, string> = {
  message: 'Chat message',
  announcement: 'Group announcement',
  event_created: 'New event',
  event_updated: 'Event changed',
  group_join: 'Group join',
  wallet_redemption: 'Code redeemed',
  listing_expiring: 'Listing expiring',
  report_filed: 'Report alert',
  report_resolved: 'Report reviewed',
  sanction: 'Suspension or ban',
  appeal_filed: 'Appeal alert',
  appeal_resolved: 'Appeal decided',
  broadcast_announcement: 'Broadcast: announcement',
  broadcast_promotion: 'Broadcast: promotion',
  broadcast_test: 'Broadcast test',
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const COLUMNS: DataColumn<LogEntry>[] = [
  { key: 'time', label: 'When', value: (r) => when(r.createdAt), sortValue: (r) => r.createdAt, flex: 1.2 },
  { key: 'event', label: 'What', value: (r) => EVENT_LABEL[r.event] ?? r.event, flex: 1.4 },
  { key: 'channel', label: 'Channel', value: (r) => (r.channel === 'push' ? 'Push' : 'Email'), flex: 0.7 },
  { key: 'result', label: 'Result', value: (r) => (r.ok ? 'Delivered to provider' : `Failed${r.error ? `: ${r.error}` : ''}`), flex: 1.6 },
  { key: 'person', label: 'Person', value: (r) => r.userId ?? '', flex: 1.4 },
];

/**
 * Notification log (docs/messages-design.md): every push and email the app sent in the last 90 days, with the result
 * the provider returned (Expo for push, Resend for email). Admins only.
 */
export default function AdminNotificationLog() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(() => listNotificationLog(2000));
  const [filter, setFilter] = useState<'all' | 'failed'>('all');
  const rows = useMemo(() => (data ?? []).filter((r) => filter === 'all' || !r.ok), [data, filter]);
  const dayAgo = Date.now() - 86_400_000;
  const recent = (data ?? []).filter((r) => new Date(r.createdAt).getTime() > dayAgo);
  const failed24 = recent.filter((r) => !r.ok).length;

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Notification log
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[4] }}>
        {`Every push and email sent in the last 90 days. Last 24 hours: ${recent.length} sent, ${failed24} failed.`}
      </AppText>
      <View style={{ marginBottom: theme.space[4] }}>
        <ChipGrid
          options={[
            { value: 'all', label: 'All' },
            { value: 'failed', label: 'Failed only' },
          ]}
          value={filter}
          onChange={(v) => setFilter(v as 'all' | 'failed')}
        />
      </View>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card style={{ gap: theme.space[3] }}>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={() => void refresh()} />
        </Card>
      ) : (
        <DataTable rows={rows} columns={COLUMNS} rowKey={(r) => String(r.id)} csvName="teamin-notification-log" searchPlaceholder="Filter by type, result or person" emptyText="Nothing sent yet." />
      )}
    </Screen>
  );
}
