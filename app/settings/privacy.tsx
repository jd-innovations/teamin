import { Stack } from 'expo-router';
import React from 'react';

import { AppText, Card, Screen } from '@/components';
import { useTheme } from '@/theme';

export default function PrivacyScreen() {
  const theme = useTheme();

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Privacy & Safety' }} />

      <SectionTitle>Reporting</SectionTitle>
      <Card style={{ marginBottom: theme.space[7] }}>
        <AppText>
          Long-press (or right-click on web) any message to report it. Reports go to your group and
          organization's admins, who can remove the message or act on the sender from the admin dashboard.
        </AppText>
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
          You can delete your account at any time from this screen. Deleting removes your profile,
          memberships, and wallet, and marks your past messages as deleted. This cannot be undone.
        </AppText>
      </Card>
    </Screen>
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
