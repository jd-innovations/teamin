import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, DataTable, Screen, Sheet, type DataColumn } from '@/components';
import { changedFields, listActivity, type AdminActivity } from '@/lib/admin';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

const TABLE_LABEL: Record<string, string> = {
  profiles: 'Member',
  listings: 'Listing',
  messages: 'Message',
  message_reports: 'Message report',
  content_reports: 'Report',
  groups: 'Group',
  events: 'Event',
  announcements: 'Announcement',
  group_files: 'Group file',
  group_members: 'Group member',
  directory_moderation: 'Directory',
  promo_codes: 'Promo code',
  app_settings: 'Setting',
  accounts: 'Account',
};

const ACTION_LABEL: Record<string, string> = { insert: 'Created', update: 'Changed', delete: 'Removed' };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const COLUMNS: DataColumn<AdminActivity>[] = [
  { key: 'time', label: 'When', value: (r) => when(r.createdAt), sortValue: (r) => r.createdAt, flex: 1.2 },
  { key: 'who', label: 'Who', value: (r) => `${r.actorName ?? 'Unknown'}${r.actorRole ? ` (${r.actorRole})` : ''}`, flex: 1.2 },
  { key: 'action', label: 'Action', value: (r) => `${ACTION_LABEL[r.action] ?? r.action} ${(TABLE_LABEL[r.tableName] ?? r.tableName).toLowerCase()}` },
  { key: 'fields', label: 'Fields', value: (r) => (r.action === 'update' ? changedFields(r).filter((f) => f !== 'updated_at').join(', ') : ''), flex: 1.4 },
  { key: 'record', label: 'Record', value: (r) => r.recordId ?? '', flex: 1.2 },
];

/**
 * Activity log (docs/admin-foundation-design.md): every change an admin or moderator makes to someone
 * else's content, written by the database and append-only. Admins only.
 */
export default function AdminActivityLog() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(() => listActivity(1000));
  const [open, setOpen] = useState<AdminActivity | null>(null);

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Activity log
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        Every change an admin or moderator made to other people's content: bans, removals, report decisions, settings. Entries can't be
        edited or deleted. Showing the latest 1,000.
      </AppText>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <View style={{ gap: theme.space[3] }}>
          <AppText>{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={() => void refresh()} />
        </View>
      ) : (
        <DataTable
          rows={data ?? []}
          columns={COLUMNS}
          rowKey={(r) => String(r.id)}
          onRowPress={setOpen}
          csvName="teamin-activity-log"
          searchPlaceholder="Filter by person, action, field or record"
          emptyText="No admin actions yet."
        />
      )}

      <Sheet visible={open !== null} onClose={() => setOpen(null)}>
        {open ? <EntryDetail entry={open} /> : null}
        <Button label="Close" variant="ghost" onPress={() => setOpen(null)} />
      </Sheet>
    </Screen>
  );
}

function EntryDetail({ entry }: { entry: AdminActivity }) {
  const theme = useTheme();
  const fields = changedFields(entry).filter((f) => f !== 'updated_at');
  const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v));
  return (
    <View style={{ gap: theme.space[3] }}>
      <AppText variant="heading">{`${ACTION_LABEL[entry.action] ?? entry.action} ${(TABLE_LABEL[entry.tableName] ?? entry.tableName).toLowerCase()}`}</AppText>
      <AppText variant="bodySmall" color="secondary">
        {`${entry.actorName ?? 'Unknown'}${entry.actorRole ? ` (${entry.actorRole})` : ''} · ${when(entry.createdAt)} · ${entry.recordId ?? ''}`}
      </AppText>
      {fields.slice(0, 20).map((f) => (
        <View key={f} style={{ gap: theme.space[1] }}>
          <AppText variant="label" color="secondary">
            {f.toUpperCase()}
          </AppText>
          {entry.action !== 'insert' ? (
            <AppText variant="bodySmall" color="tertiary" numberOfLines={4}>
              {`Before: ${show(entry.before?.[f])}`}
            </AppText>
          ) : null}
          {entry.action !== 'delete' ? (
            <AppText variant="bodySmall" numberOfLines={4}>
              {`After: ${show(entry.after?.[f])}`}
            </AppText>
          ) : null}
        </View>
      ))}
    </View>
  );
}
