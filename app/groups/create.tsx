import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { AppText, Button, Screen, TextField } from '@/components';
import { useGroups } from '@/lib/groups';
import { useTheme } from '@/theme';

export default function CreateGroupScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { createGroup } = useGroups();

  const [name, setName] = useState('');
  const [sport, setSport] = useState('');
  const [description, setDescription] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>();

  const nameError = submitted && name.trim().length < 2 ? 'Give the group a name.' : undefined;
  const sportError = submitted && sport.trim().length === 0 ? 'What sport or activity is this for?' : undefined;

  async function onSubmit() {
    setSubmitted(true);
    if (name.trim().length < 2 || sport.trim().length === 0) return;
    setSaving(true);
    setSubmitError(undefined);
    try {
      const group = await createGroup({ name, sport, description });
      // Replace the modal with the new group's detail so back returns to the list.
      router.replace({ pathname: '/groups/[id]', params: { id: group.id } });
    } catch {
      setSubmitError('Could not create the group. Check your connection and try again.');
      setSaving(false);
    }
  }

  return (
    <Screen background="secondary">
      <AppText color="secondary" style={{ marginBottom: theme.space[6] }}>
        You will be the admin. A join code is generated automatically so you can invite members.
      </AppText>

      <TextField
        label="Group name"
        placeholder="Riverside Hawks U12"
        value={name}
        onChangeText={setName}
        error={nameError}
        autoFocus
        autoCapitalize="words"
        returnKeyType="next"
        style={{ marginBottom: theme.space[5] }}
      />
      <TextField
        label="Sport or activity"
        placeholder="Soccer"
        value={sport}
        onChangeText={setSport}
        error={sportError}
        autoCapitalize="words"
        returnKeyType="next"
        style={{ marginBottom: theme.space[5] }}
      />
      <TextField
        label="Description"
        hint="Optional. Practice times, location, anything new members should know."
        placeholder="Practices Tue/Thu at Riverside Park"
        value={description}
        onChangeText={setDescription}
        multiline
        style={{ marginBottom: theme.space[7] }}
      />

      {submitError ? (
        <AppText variant="bodySmall" style={{ marginBottom: theme.space[4] }}>
          {submitError}
        </AppText>
      ) : null}
      <Button label="Create group" onPress={onSubmit} loading={saving} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} disabled={saving} style={{ marginTop: theme.space[3] }} />
    </Screen>
  );
}
