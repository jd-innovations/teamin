import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Screen, TextField } from '@/components';
import { deleteGroup, listGroups, updateGroup, type AdminGroup } from '@/lib/admin';
import { formatEventDate } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

export default function AdminGroups() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listGroups);

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[5] }}>
        Groups
      </AppText>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={refresh} style={{ marginTop: theme.space[4] }} />
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {(data ?? []).map((g) => (
            <GroupRow key={g.id} group={g} onChanged={refresh} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function GroupRow({ group, onChanged }: { group: AdminGroup; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [name, setName] = useState(group.name);
  const [sport, setSport] = useState(group.sport);
  const [description, setDescription] = useState(group.description);
  const [busy, setBusy] = useState(false);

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
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{group.name}</AppText>
          <AppText variant="bodySmall" color="secondary">
            {group.sport} · {group.memberCount} members · code {group.joinCode} · by {group.creatorName} · {formatEventDate(group.createdAt)}
          </AppText>
        </View>
        {mode === 'view' ? (
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Edit" variant="secondary" size="sm" onPress={() => setMode('edit')} />
            <Button label="Remove" variant="ghost" size="sm" onPress={() => setMode('delete')} />
          </View>
        ) : null}
      </View>

      {mode === 'edit' ? (
        <View style={{ gap: theme.space[3] }}>
          <TextField label="Name" value={name} onChangeText={setName} />
          <TextField label="Sport" value={sport} onChangeText={setSport} />
          <TextField label="Description" value={description} onChangeText={setDescription} multiline />
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Save" size="sm" loading={busy} disabled={name.trim().length < 2 || sport.trim().length === 0} onPress={() => void run(() => updateGroup(group.id, { name: name.trim(), sport: sport.trim(), description: description.trim() }))} />
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setMode('view')} />
          </View>
        </View>
      ) : null}

      {mode === 'delete' ? (
        <View style={{ gap: theme.space[3] }}>
          <AppText variant="bodySmall" color="secondary">
            Deletes the group, its roster, events and chat history. Cannot be undone.
          </AppText>
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Delete group" variant="destructive" size="sm" loading={busy} onPress={() => void run(() => deleteGroup(group.id))} />
            <Button label="Cancel" variant="ghost" size="sm" onPress={() => setMode('view')} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}
