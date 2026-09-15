import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { AppText, Button, Screen, TextField } from '@/components';
import { normalizeJoinCode, useGroups } from '@/lib/groups';
import { useTheme } from '@/theme';

const CODE_LENGTH = 6;

export default function JoinGroupScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { joinByCode } = useGroups();

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();

  const normalized = normalizeJoinCode(code);
  const canSubmit = normalized.length === CODE_LENGTH;

  function onSubmit() {
    if (!canSubmit) {
      setError(`Codes are ${CODE_LENGTH} characters.`);
      return;
    }
    const result = joinByCode(normalized);
    if (!result.ok) {
      setError(
        result.reason === 'already_member'
          ? 'You are already a member of that group.'
          : 'No group matches that code. Check it and try again.',
      );
      return;
    }
    router.replace({ pathname: '/groups/[id]', params: { id: result.group.id } });
  }

  return (
    <Screen background="secondary">
      <AppText color="secondary" style={{ marginBottom: theme.space[6] }}>
        Enter the code your coach or organizer shared with you.
      </AppText>

      <TextField
        label="Join code"
        placeholder="ABC123"
        value={code}
        onChangeText={(text) => {
          setCode(text.toUpperCase());
          if (error) setError(undefined);
        }}
        error={error}
        hint={error ? undefined : `${CODE_LENGTH} letters and numbers, not case sensitive.`}
        autoFocus
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={CODE_LENGTH + 2}
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        style={{ marginBottom: theme.space[7] }}
      />

      <Button label="Join group" onPress={onSubmit} disabled={!canSubmit} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} style={{ marginTop: theme.space[3] }} />
    </Screen>
  );
}
