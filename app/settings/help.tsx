import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import React from 'react';
import { Linking, Pressable, View } from 'react-native';

import { AppText, Card, Screen } from '@/components';
import { useTheme } from '@/theme';

// Placeholder until the launch domain (joinnapp.com vs joinn.app) is finalized per the plan's open dependencies.
const SUPPORT_EMAIL = 'support@teamjoined.app';

export default function HelpScreen() {
  const theme = useTheme();

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Help & Support' }} />

      <SectionTitle>Contact</SectionTitle>
      <Card padded={false} style={{ marginBottom: theme.space[7] }}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Email ${SUPPORT_EMAIL}`}
          onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[4],
            padding: theme.space[5],
            backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
          })}
        >
          <Ionicons name="mail-outline" size={theme.space[6]} color={theme.color.icon.secondary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Email support</AppText>
            <AppText variant="bodySmall" color="secondary">
              {SUPPORT_EMAIL}
            </AppText>
          </View>
        </Pressable>
      </Card>

      <SectionTitle>Common questions</SectionTitle>
      <Card style={{ gap: theme.space[4] }}>
        <QA question="How do I join a team?" answer='Ask your coach or organizer for a join code, then enter it on the Groups tab.' />
        <QA question="Can I remove a message I sent?" answer="Yes — long-press (or right-click on web) your own message and choose Delete." />
        <QA question="How does the marketplace work?" answer="You arrange payment and pickup directly with the buyer or seller. Team Joined does not process payments." />
      </Card>
    </Screen>
  );
}

function QA({ question, answer }: { question: string; answer: string }) {
  const theme = useTheme();
  return (
    <View>
      <AppText variant="bodyStrong" style={{ marginBottom: theme.space[1] }}>
        {question}
      </AppText>
      <AppText color="secondary">{answer}</AppText>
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
