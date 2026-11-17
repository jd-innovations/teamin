import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Avatar, Button, Card, ChipGrid, Screen, TextField } from '@/components';
import { listDirectoryEntries, setDirectoryHidden, type AdminDirectoryEntry } from '@/lib/admin';
import { ROLE_LABEL, SKILL_LABEL, type DirectoryRole, type Skill } from '@/lib/directory';
import { formatEventDate } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

type Filter = 'listed' | 'hidden' | 'reported' | 'all';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'listed', label: 'Visible in search' },
  { value: 'reported', label: 'Reported' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'all', label: 'All entries' },
];

/** Directory entries. Admins can hide a person from search without banning the account. */
export default function AdminDirectory() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listDirectoryEntries);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('listed');

  const q = query.trim().toLowerCase();
  const visible = (data ?? [])
    .filter((e) => !q || e.displayName.toLowerCase().includes(q) || e.areaName.toLowerCase().includes(q))
    .filter((e) =>
      filter === 'all'
        ? true
        : filter === 'hidden'
          ? e.hiddenAt !== null
          : filter === 'reported'
            ? e.openReports > 0
            : e.listed && e.adultConfirmed && !e.hiddenAt && !e.bannedAt,
    );

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Directory
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        Hiding removes someone from search and the map. Their account, chats and groups are unaffected, and they see a notice on their
        directory profile.
      </AppText>
      <TextField label="Search" placeholder="Name or area" value={query} onChangeText={setQuery} style={{ marginBottom: theme.space[4] }} />
      <View style={{ marginBottom: theme.space[5] }}>
        <ChipGrid options={FILTERS} value={filter} onChange={(v) => setFilter(v as Filter)} />
      </View>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={refresh} style={{ marginTop: theme.space[4] }} />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <AppText color="secondary">No entries match.</AppText>
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {visible.map((e) => (
            <EntryRow key={e.userId} entry={e} onChanged={refresh} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function statusText(e: AdminDirectoryEntry): string {
  if (e.bannedAt) return 'Banned';
  if (e.hiddenAt) return `Hidden ${formatEventDate(e.hiddenAt)}`;
  if (!e.listed) return 'Not listed';
  if (!e.adultConfirmed) return 'Not 18+ confirmed';
  return 'Visible';
}

function EntryRow({ entry, onChanged }: { entry: AdminDirectoryEntry; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const [hiding, setHiding] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(hidden: boolean, why: string) {
    setBusy(true);
    setFailed(false);
    try {
      await setDirectoryHidden(entry.userId, hidden, why);
      setHiding(false);
      setReason('');
      await onChanged();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const role = ROLE_LABEL[entry.role as DirectoryRole] ?? entry.role;

  return (
    <Card style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
        <Avatar name={entry.displayName} uri={entry.avatarUrl} size="md" />
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <AppText variant="bodyStrong">{entry.displayName}</AppText>
          <AppText variant="bodySmall" color="secondary">
            {role}
            {entry.areaName ? ` · ${entry.areaName}` : ''} · {statusText(entry)}
            {entry.openReports > 0 ? ` · ${entry.openReports} open report${entry.openReports === 1 ? '' : 's'}` : ''}
          </AppText>
        </View>
        {entry.hiddenAt ? (
          <Button label="Unhide" variant="secondary" size="sm" loading={busy} onPress={() => void run(false, '')} />
        ) : !hiding ? (
          <Button label="Hide" variant="secondary" size="sm" onPress={() => setHiding(true)} />
        ) : null}
      </View>
      {entry.sports.length > 0 ? (
        <AppText variant="bodySmall" color="secondary">
          {entry.sports.map((s) => `${s.sport} (${SKILL_LABEL[s.skill as Skill] ?? s.skill})`).join(', ')}
        </AppText>
      ) : null}
      {entry.bio ? <AppText variant="bodySmall">{entry.bio}</AppText> : null}
      {entry.hiddenAt && entry.hiddenReason ? (
        <AppText variant="caption" color="tertiary">
          Reason: {entry.hiddenReason}
        </AppText>
      ) : null}
      {hiding ? (
        <View style={{ gap: theme.space[3] }}>
          <TextField label="Reason" hint="The person sees this on their directory profile. Don't quote a report or name who reported them." value={reason} onChangeText={(t) => setReason(t.slice(0, 300))} />
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Hide from directory" variant="destructive" size="sm" loading={busy} disabled={reason.trim().length < 3} onPress={() => void run(true, reason.trim())} />
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setHiding(false)} />
          </View>
        </View>
      ) : null}
      {failed ? (
        <AppText variant="caption" color="secondary">
          Could not update. Try again.
        </AppText>
      ) : null}
    </Card>
  );
}
