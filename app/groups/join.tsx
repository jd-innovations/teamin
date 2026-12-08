import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { AppText, Button, Card, InvitePreviewCard, Screen, TextField } from '@/components';
import { haptics } from '@/lib/haptics';
import { parseInviteCode } from '@/lib/invite';
import { useInvitePreview } from '@/lib/invitePreview';
import { normalizeJoinCode, useGroups } from '@/lib/groups';
import { CODE_MAX, CODE_MIN } from '@/lib/joinRequests';
import { useTheme } from '@/theme';

/**
 * Join a team. Typed codes: enter the code, then Join group. Invite links (jointeamin.com/groups/join?code=…, flow plan
 * Batch D): the team's preview and one Join button, then "You're in!". A link never joins anyone by itself; it still
 * takes that tap.
 */
export default function JoinGroupScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { joinByCode } = useGroups();
  const params = useLocalSearchParams<{ code?: string }>();
  const invited = parseInviteCode(params.code);
  const preview = useInvitePreview(invited);
  const team = preview?.status === 'found' ? preview : null;

  const [code, setCode] = useState(invited ?? '');
  const [error, setError] = useState<string | undefined>();
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState<{ id: string; name: string } | null>(null);

  const normalized = normalizeJoinCode(code);
  const canSubmit = normalized.length >= CODE_MIN && normalized.length <= CODE_MAX && !joining;

  async function onSubmit() {
    if (normalized.length < CODE_MIN || normalized.length > CODE_MAX) {
      setError(`Codes are ${CODE_MIN} to ${CODE_MAX} letters and numbers.`);
      return;
    }
    setJoining(true);
    setError(undefined);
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
      if (team) {
        setJoined({ id: result.group.id, name: result.group.name });
        return;
      }
      router.replace({ pathname: '/groups/[id]', params: { id: result.group.id } });
    } catch {
      haptics.error();
      setError('Could not join right now. Check your connection and try again.');
    } finally {
      setJoining(false);
    }
  }

  if (joined) {
    return (
      <Screen background="secondary">
        <Card style={{ alignItems: 'center', gap: theme.space[3], paddingVertical: theme.space[7] }}>
          <Ionicons name="checkmark-circle" size={theme.space[9]} color={theme.color.icon.primary} />
          <AppText variant="title" align="center">
            You're in!
          </AppText>
          <AppText color="secondary" align="center">
            {`Welcome to ${joined.name}. Your events are on the Schedule tab, and you're in the team chat.`}
          </AppText>
        </Card>
        <Button label="See the schedule" onPress={() => router.replace('/schedule')} style={{ marginTop: theme.space[6] }} />
        <Button
          label="Go to the team"
          variant="secondary"
          onPress={() => router.replace({ pathname: '/groups/[id]', params: { id: joined.id } })}
          style={{ marginTop: theme.space[3] }}
        />
      </Screen>
    );
  }

  // Invite link with a team found: preview and one button.
  if (team) {
    return (
      <Screen background="secondary">
        <InvitePreviewCard name={team.name} sport={team.sport} coverUrl={team.coverUrl} approveMembers={team.approveMembers} />
        <View style={{ marginTop: theme.space[6], gap: theme.space[3] }}>
          <Button label={team.approveMembers ? 'Ask to join' : `Join ${team.name}`} onPress={onSubmit} loading={joining} disabled={joining} />
          {error ? (
            <AppText variant="bodySmall" align="center">
              {error}
            </AppText>
          ) : null}
          <AppText variant="caption" color="secondary" align="center">
            {team.approveMembers ? 'An admin sees your name and photo and lets you in.' : 'The team sees your name and photo.'}
          </AppText>
          <Button label="Not now" variant="ghost" onPress={() => router.back()} />
        </View>
      </Screen>
    );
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
