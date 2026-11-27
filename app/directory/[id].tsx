import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { AppText, Avatar, BlockUserSheet, Button, Card, Location, ReportSheet, Screen } from '@/components';
import { ROLE_LABEL, SKILL_LABEL, directoryPerson, formatMiles } from '@/lib/directory';
import { useMessages } from '@/lib/messages';
import { useSafety } from '@/lib/safety';
import { useTheme } from '@/theme';

/** A directory profile: who they are, what they play, roughly where, and a way to message them. */
export default function DirectoryProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { openDirect } = useMessages();
  const { block, reportUser } = useSafety();
  const person = directoryPerson(id);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);

  if (!person) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Profile' }} />
        <Card style={{ gap: theme.space[2] }}>
          <AppText variant="heading">Profile not available</AppText>
          <AppText color="secondary">Open it from the directory. People can stop being listed at any time.</AppText>
          <Button label="Back to the directory" variant="secondary" onPress={() => router.replace('/directory')} />
        </Card>
      </Screen>
    );
  }

  async function message() {
    setBusy(true);
    setError(null);
    try {
      const conversationId = await openDirect(person!.userId);
      router.push({ pathname: '/conversations/[id]', params: { id: conversationId } });
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(
        code === '54000'
          ? "You've started a lot of new chats today. Try again tomorrow."
          : code === '42501'
            ? "You can't message this person."
            : 'Could not open a chat. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: person.displayName }} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], marginBottom: theme.space[6] }}>
        <Avatar name={person.displayName} uri={person.avatarUrl} size="lg" />
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <AppText variant="title">{person.displayName}</AppText>
          <AppText color="secondary">
            {ROLE_LABEL[person.role]}
            {person.areaName ? ` · ${person.areaName}` : ''}
            {person.distanceKm !== null ? ` · ${formatMiles(person.distanceKm)}` : ''}
          </AppText>
        </View>
      </View>

      {person.sports.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2], marginBottom: theme.space[6] }}>
          {person.sports.map((s) => (
            <View
              key={s.sport}
              style={{
                paddingHorizontal: theme.space[4],
                paddingVertical: theme.space[2],
                borderRadius: theme.radius.full,
                backgroundColor: theme.color.surface.card,
                borderWidth: theme.borderWidth.thin,
                borderColor: theme.color.border.subtle,
              }}
            >
              <AppText variant="bodySmall">
                {s.sport} · {SKILL_LABEL[s.skill]}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {person.bio ? (
        <Card style={{ marginBottom: theme.space[6] }}>
          <AppText>{person.bio}</AppText>
        </Card>
      ) : null}

      {person.latitude !== null && person.longitude !== null ? (
        <View style={{ marginBottom: theme.space[6] }}>
          <Location name={person.areaName || 'Area'} address="" latitude={person.latitude} longitude={person.longitude} approximate />
        </View>
      ) : null}

      <Button label={`Message ${person.displayName.split(' ')[0]}`} onPress={() => void message()} loading={busy} />
      {error ? (
        <AppText variant="bodySmall" style={{ marginTop: theme.space[3] }}>
          {error}
        </AppText>
      ) : null}
      <View style={{ flexDirection: 'row', gap: theme.space[3], marginTop: theme.space[3] }}>
        <Button label="Report" variant="ghost" onPress={() => setReporting(true)} style={{ flex: 1 }} />
        <Button label="Block" variant="ghost" onPress={() => setBlocking(true)} style={{ flex: 1 }} />
      </View>

      <ReportSheet visible={reporting} title={`Report ${person.displayName}`} target="user" onClose={() => setReporting(false)} onSubmit={(input) => reportUser(person.userId, input)} />
      <BlockUserSheet
        name={blocking ? person.displayName : null}
        onClose={() => setBlocking(false)}
        onConfirm={async () => {
          await block({ id: person.userId, displayName: person.displayName, avatarUrl: person.avatarUrl });
          router.back();
        }}
      />
    </Screen>
  );
}
