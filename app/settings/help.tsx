import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import React from 'react';
import { Linking, Pressable, View } from 'react-native';

import { AppText, Card, Screen } from '@/components';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { useTheme } from '@/theme';

export default function HelpScreen() {
  const theme = useTheme();
  const router = useRouter();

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

      <SectionTitle>Rules</SectionTitle>
      <Card padded={false} style={{ marginBottom: theme.space[7] }}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Terms of Use and Community Guidelines"
          onPress={() => router.push('/terms')}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[4],
            padding: theme.space[5],
            backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
          })}
        >
          <Ionicons name="document-text-outline" size={theme.space[6]} color={theme.color.icon.secondary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Terms & Community Guidelines</AppText>
            <AppText variant="bodySmall" color="secondary">
              What's allowed, how reports work
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
        </Pressable>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Privacy Policy"
          onPress={() => router.push('/privacy')}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[4],
            padding: theme.space[5],
            borderTopWidth: theme.borderWidth.thin,
            borderTopColor: theme.color.border.subtle,
            backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
          })}
        >
          <Ionicons name="lock-closed-outline" size={theme.space[6]} color={theme.color.icon.secondary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Privacy Policy</AppText>
            <AppText variant="bodySmall" color="secondary">
              What we collect and who sees it
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
        </Pressable>
      </Card>

      <SectionTitle>Common questions</SectionTitle>
      <Card style={{ gap: theme.space[4] }}>
        <QA question="How do I join a team?" answer='Ask your coach or organizer for a join code, then enter it on the Groups tab.' />
        <QA question="Can I remove a message I sent?" answer="Yes — long-press (or right-click on web) your own message and choose Delete." />
        <QA question="How does the marketplace work?" answer="You arrange payment and pickup directly with the buyer or seller. TeamIn does not process payments." />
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
