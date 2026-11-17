import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { AppText, Avatar, Button, Card, Screen } from '@/components';
import { useSafety, type BlockedUser } from '@/lib/safety';
import { useTheme } from '@/theme';

export default function PrivacyScreen() {
  const theme = useTheme();
  const { blocked } = useSafety();

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Privacy & Safety' }} />

      <SectionTitle>Reporting and blocking</SectionTitle>
      <Card style={{ gap: theme.space[3], marginBottom: theme.space[7] }}>
        <AppText>
          Long-press (or right-click on web) any message to report it or block the sender. In a direct message, use the
          menu at the top right. On a marketplace listing, use Report listing or Block seller.
        </AppText>
        <AppText>
          Reports go to Team Joined's moderators, who can remove content or suspend the account. Blocking hides that person's
          messages and listings from you and stops direct messages both ways. They aren't told.
        </AppText>
      </Card>

      <SectionTitle>Blocked users</SectionTitle>
      <Card padded={blocked.length === 0} style={{ marginBottom: theme.space[7] }}>
        {blocked.length === 0 ? (
          <AppText color="secondary">You haven't blocked anyone.</AppText>
        ) : (
          blocked.map((person, index) => <BlockedRow key={person.id} person={person} showDivider={index < blocked.length - 1} />)
        )}
      </Card>

      <SectionTitle>Who can see what</SectionTitle>
      <Card style={{ gap: theme.space[3], marginBottom: theme.space[7] }}>
        <AppText>Group content — roster, schedule, chat — is visible only to that group's members.</AppText>
        <AppText>Marketplace listings and your display name are visible to everyone using Team Joined.</AppText>
        <AppText>Your email and account details are never shown to other members.</AppText>
      </Card>

      <SectionTitle>Your data</SectionTitle>
      <Card>
        <AppText>
          You can delete your account at any time from the Me tab. Deleting removes your profile,
          memberships, and wallet, and marks your past messages as deleted. This cannot be undone.
        </AppText>
      </Card>
    </Screen>
  );
}

function BlockedRow({ person, showDivider }: { person: BlockedUser; showDivider: boolean }) {
  const theme = useTheme();
  const { unblock } = useSafety();
  const [busy, setBusy] = useState(false);

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        paddingHorizontal: theme.space[5],
        paddingVertical: theme.space[3],
        borderBottomWidth: showDivider ? theme.borderWidth.thin : 0,
        borderBottomColor: theme.color.border.subtle,
      }}
    >
      <Avatar name={person.displayName} uri={person.avatarUrl} size="sm" />
      <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
        {person.displayName}
      </AppText>
      <Button
        label="Unblock"
        variant="secondary"
        size="sm"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await unblock(person.id);
          } finally {
            setBusy(false);
          }
        }}
      />
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
      {children.toUpperCase()}
    </AppText>
  );
}
