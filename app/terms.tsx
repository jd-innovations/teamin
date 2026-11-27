import { Stack } from 'expo-router';
import React from 'react';
import { Linking, View } from 'react-native';

import { AppText, Card, Screen } from '@/components';
import { COMMUNITY_GUIDELINES, SUPPORT_EMAIL, TERMS_OF_USE, TERMS_UPDATED, type TermsSection } from '@/lib/terms';
import { useTheme } from '@/theme';

/**
 * Terms of Use and Community Guidelines. Outside the sign-in wall, so it is also the public page at
 * https://jointeamin.com/terms (linked from the App Store listing and the sign-in screen).
 */
export default function TermsScreen() {
  const theme = useTheme();

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Terms & Guidelines' }} />

      <AppText variant="title" accessibilityRole="header" style={{ marginBottom: theme.space[2] }}>
        TeamIn Terms of Use and Community Guidelines
      </AppText>
      <AppText variant="bodySmall" color="secondary" style={{ marginBottom: theme.space[6] }}>
        Last updated {TERMS_UPDATED}
      </AppText>

      <SectionTitle>Community Guidelines</SectionTitle>
      <Card style={{ gap: theme.space[5], marginBottom: theme.space[7] }}>
        {COMMUNITY_GUIDELINES.map((s) => (
          <Section key={s.title} section={s} />
        ))}
      </Card>

      <SectionTitle>Terms of Use</SectionTitle>
      <Card style={{ gap: theme.space[5], marginBottom: theme.space[6] }}>
        {TERMS_OF_USE.map((s) => (
          <Section key={s.title} section={s} />
        ))}
      </Card>

      <AppText
        variant="bodySmall"
        color="secondary"
        accessibilityRole="link"
        onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
        style={{ textDecorationLine: 'underline', marginBottom: theme.space[6] }}
      >
        Contact {SUPPORT_EMAIL}
      </AppText>
    </Screen>
  );
}

function Section({ section }: { section: TermsSection }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      <AppText variant="bodyStrong" accessibilityRole="header">
        {section.title}
      </AppText>
      {section.paragraphs?.map((p) => (
        <AppText key={p} color="secondary">
          {p}
        </AppText>
      ))}
      {section.bullets?.map((b) => (
        <View key={b} style={{ flexDirection: 'row', gap: theme.space[2] }}>
          <AppText color="secondary">•</AppText>
          <AppText color="secondary" style={{ flex: 1 }}>
            {b}
          </AppText>
        </View>
      ))}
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
