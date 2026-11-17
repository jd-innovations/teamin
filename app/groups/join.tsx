import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { haptics } from '@/lib/haptics';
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
  const [joining, setJoining] = useState(false);

  const normalized = normalizeJoinCode(code);
  const canSubmit = normalized.length === CODE_LENGTH && !joining;

  async function onSubmit() {
    if (normalized.length !== CODE_LENGTH) {
      setError(`Codes are ${CODE_LENGTH} characters.`);
      return;
    }
    setJoining(true);
    try {
      const result = await joinByCode(normalized);
      if (!result.ok) {
        haptics.error();
        setError(
          result.reason === 'already_member'
            ? 'You are already a member of that group.'
            : 'No group matches that code. Check it and try again.',
        );
        return;
      }
      haptics.success();
      router.replace({ pathname: '/groups/[id]', params: { id: result.group.id } });
    } catch {
      haptics.error();
      setError('Could not join right now. Check your connection and try again.');
    } finally {
      setJoining(false);
    }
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

      <Button label="Join group" onPress={onSubmit} disabled={!canSubmit} loading={joining} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} style={{ marginTop: theme.space[3] }} />
    </Screen>
  );
}
