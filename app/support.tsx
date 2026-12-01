import { Stack, useRouter } from 'expo-router';
import React from 'react';
import { Linking } from 'react-native';

import { AppText, Button, PolicySections, Screen } from '@/components';
import { useSession } from '@/lib/session';
import { SUPPORT_FAQ } from '@/lib/support';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { useTheme } from '@/theme';

/**
 * Support. Outside the sign-in wall like app/terms.tsx, so it is also the public page at
 * https://jointeamin.com/support (the App Store listing's Support URL).
 */
export default function SupportScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { isSignedIn, termsAccepted } = useSession();
  const mustAccept = isSignedIn && !termsAccepted;
  function leave() {
    if (mustAccept) router.replace('/accept-terms');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Screen background="secondary">
      <Stack.Screen
        options={{
          title: 'Support',
          headerLeft: mustAccept ? () => <Button label="Back" variant="ghost" size="sm" onPress={leave} /> : undefined,
        }}
      />

      <AppText variant="title" accessibilityRole="header" style={{ marginBottom: theme.space[2] }}>
        TeamIn Support
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[4] }}>
        TeamIn keeps your team’s schedule, chat and gear in one place. Questions, problems or feedback: email us and a
        person will reply, usually within one business day.
      </AppText>
      <Button
        label={`Email ${SUPPORT_EMAIL}`}
        onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
        style={{ marginBottom: theme.space[7] }}
      />

      <PolicySections sections={SUPPORT_FAQ} />

      <AppText
        variant="bodySmall"
        color="secondary"
        accessibilityRole="link"
        onPress={() => router.push('/terms')}
        style={{ textDecorationLine: 'underline', marginBottom: theme.space[4] }}
      >
        Terms & Community Guidelines
      </AppText>
      <AppText
        variant="bodySmall"
        color="secondary"
        accessibilityRole="link"
        onPress={() => router.push('/privacy')}
        style={{ textDecorationLine: 'underline', marginBottom: theme.space[6] }}
      >
        Privacy Policy
      </AppText>

      <Button label={mustAccept || router.canGoBack() ? 'Back' : 'Open TeamIn'} variant="secondary" onPress={leave} style={{ marginBottom: theme.space[6] }} />
    </Screen>
  );
}
