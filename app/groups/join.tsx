import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { haptics } from '@/lib/haptics';
import { parseInviteCode } from '@/lib/invite';
import { AppText, Button, Screen, TextField } from '@/components';
import { normalizeJoinCode, useGroups } from '@/lib/groups';
import { CODE_MAX, CODE_MIN } from '@/lib/joinRequests';
import { useTheme } from '@/theme';

export default function JoinGroupScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { joinByCode } = useGroups();
  // Invite links (jointeamin.com/groups/join?code=…) fill the code in; joining still takes a tap.
  const params = useLocalSearchParams<{ code?: string }>();
  const invited = parseInviteCode(params.code);

  const [code, setCode] = useState(invited ?? '');
  const [error, setError] = useState<string | undefined>();
  const [joining, setJoining] = useState(false);

  const normalized = normalizeJoinCode(code);
  const canSubmit = normalized.length >= CODE_MIN && normalized.length <= CODE_MAX && !joining;

  async function onSubmit() {
    if (normalized.length < CODE_MIN || normalized.length > CODE_MAX) {
      setError(`Codes are ${CODE_MIN} to ${CODE_MAX} letters and numbers.`);
      return;
    }
    setJoining(true);
    try {
      const result = await joinByCode(normalized);
      if (!result.ok && (result.reason === 'requested' || result.reason === 'already_requested')) {
        haptics.success();
        router.replace({ pathname: '/groups/requested', params: { groupId: result.groupId, name: result.groupName } });
        return;
      }
      if (!result.ok) {
        haptics.error();
        setError(
          result.reason === 'already_member'
            ? 'You are already a member of that group.'
            : result.reason === 'rate_limited'
              ? 'Too many wrong codes. Wait an hour and try again.'
              : `No group matches ${normalized}. Check each character (B or 8, S or 5, Z or 2) and try again.`,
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
        {invited ? "You've been invited to a group on TeamIn. Tap Join group to join it." : 'Enter the code your coach or organizer shared with you.'}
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
        hint={error ? undefined : 'Letters and numbers, not case sensitive.'}
        autoFocus={!invited}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={CODE_MAX + 4}
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        style={{ marginBottom: theme.space[7] }}
      />

      <Button label="Join group" onPress={onSubmit} disabled={!canSubmit} loading={joining} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} style={{ marginTop: theme.space[3] }} />
    </Screen>
  );
}
