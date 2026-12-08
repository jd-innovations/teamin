import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components';
import { haptics } from '@/lib/haptics';
import { cancelJoinRequest, joinCodeErrorText, loadMyJoinRequests } from '@/lib/joinRequests';
import { useTheme } from '@/theme';

/**
 * After using the code of a team that approves members (docs/join-requests-design.md): the request is waiting for an
 * admin. Only the team's name is known here; the Groups tab keeps a "Waiting for approval" line until it's decided.
 */
export default function JoinRequestedScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { groupId, name } = useLocalSearchParams<{ groupId?: string; name?: string }>();
  const teamName = name || 'the team';
  const [busy, setBusy] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      const mine = await loadMyJoinRequests();
      const request = mine.find((r) => r.groupId === groupId);
      if (request) await cancelJoinRequest(request.id);
      haptics.success();
      setCancelled(true);
    } catch (e) {
      haptics.error();
      setError(joinCodeErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Join a group' }} />
      <Card style={{ alignItems: 'center', gap: theme.space[3], paddingVertical: theme.space[7] }}>
        <View
          style={{
            width: theme.space[10],
            height: theme.space[10],
            borderRadius: theme.radius.full,
            backgroundColor: theme.color.surface.sunken,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={cancelled ? 'close' : 'time-outline'} size={theme.space[7]} color={theme.color.icon.primary} />
        </View>
        <AppText variant="heading" align="center" accessibilityRole="header">
          {cancelled ? 'Request cancelled' : 'Request sent'}
        </AppText>
        <AppText color="secondary" align="center">
          {cancelled
            ? `You won't join ${teamName} unless you use the code again.`
            : `An admin of ${teamName} needs to let you in. You'll get a notification when they do.`}
        </AppText>
      </Card>

      <Button label="Back to Groups" variant="secondary" onPress={() => router.replace('/groups')} style={{ marginTop: theme.space[6] }} />
      {!cancelled && groupId ? (
        <Button label="Cancel request" variant="ghost" loading={busy} onPress={() => void cancel()} style={{ marginTop: theme.space[3] }} />
      ) : null}
      {error ? (
        <AppText variant="bodySmall" align="center" style={{ marginTop: theme.space[3] }}>
          {error}
        </AppText>
      ) : null}
    </Screen>
  );
}
