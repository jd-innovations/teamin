import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Avatar, Button, Card, Screen, TextField } from '@/components';
import { banUser, deleteUser, listUsers, unbanUser, updateUser, type AdminUser } from '@/lib/admin';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

export default function AdminUsers() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listUsers);
  const [query, setQuery] = useState('');

  const filtered = (data ?? []).filter((u) => u.displayName.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[5] }}>
        Users
      </AppText>
      <TextField label="Search" placeholder="Name" value={query} onChangeText={setQuery} style={{ marginBottom: theme.space[5] }} />
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={refresh} style={{ marginTop: theme.space[4] }} />
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {filtered.map((u) => (
            <UserRow key={u.id} user={u} onChanged={refresh} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function UserRow({ user, onChanged }: { user: AdminUser; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const { user: me } = useSession();
  const [mode, setMode] = useState<'view' | 'edit' | 'ban' | 'delete'>('view');
  const [name, setName] = useState(user.displayName);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const isMe = user.id === me.id;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      setMode('view');
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: theme.space[4] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
        <Avatar name={user.displayName} size="md" />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">
            {user.displayName}
            {isMe ? ' (you)' : ''}
          </AppText>
          <AppText variant="bodySmall" color="secondary">
            {user.role === 'admin' ? 'Admin' : 'Member'} · {user.groupCount} groups · {user.activeListings} listings
            {user.bannedAt ? ` · Banned${user.bannedReason ? `: ${user.bannedReason}` : ''}` : ''}
          </AppText>
        </View>
        {mode === 'view' ? (
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Edit" variant="secondary" size="sm" onPress={() => setMode('edit')} />
            {user.bannedAt ? (
              <Button label="Unban" variant="secondary" size="sm" loading={busy} onPress={() => void run(() => unbanUser(user.id))} />
            ) : (
              <Button label="Ban" variant="secondary" size="sm" disabled={isMe} onPress={() => setMode('ban')} />
            )}
            <Button label="Remove" variant="ghost" size="sm" disabled={isMe} onPress={() => setMode('delete')} />
          </View>
        ) : null}
      </View>

      {mode === 'edit' ? (
        <View style={{ gap: theme.space[3] }}>
          <TextField label="Display name" value={name} onChangeText={setName} />
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Save" size="sm" loading={busy} onPress={() => void run(() => updateUser(user.id, { displayName: name.trim() }))} />
            <Button
              label={user.role === 'admin' ? 'Make member' : 'Make admin'}
              variant="secondary"
              size="sm"
              disabled={isMe}
              onPress={() => void run(() => updateUser(user.id, { role: user.role === 'admin' ? 'member' : 'admin' }))}
            />
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setMode('view')} />
          </View>
        </View>
      ) : null}

      {mode === 'ban' ? (
        <View style={{ gap: theme.space[3] }}>
          <TextField label="Reason" placeholder="Shown to other admins" value={reason} onChangeText={setReason} />
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Confirm ban" variant="destructive" size="sm" loading={busy} disabled={reason.trim().length < 3} onPress={() => void run(() => banUser(user.id, reason.trim()))} />
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setMode('view')} />
          </View>
        </View>
      ) : null}

      {mode === 'delete' ? (
        <View style={{ gap: theme.space[3] }}>
          <AppText variant="bodySmall" color="secondary">
            Permanently removes this account, its memberships and responses. Cannot be undone.
          </AppText>
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Delete account" variant="destructive" size="sm" loading={busy} onPress={() => void run(() => deleteUser(user.id))} />
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setMode('view')} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}
