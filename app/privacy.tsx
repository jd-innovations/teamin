import { Stack, useRouter } from 'expo-router';
import React from 'react';
import { Linking } from 'react-native';

import { AppText, Button, PolicySections, Screen } from '@/components';
import { PRIVACY_POLICY, PRIVACY_UPDATED } from '@/lib/privacy';
import { useSession } from '@/lib/session';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { useTheme } from '@/theme';

/**
 * Privacy Policy. Outside the sign-in wall like app/terms.tsx, so it is also the public page at
 * https://jointeamin.com/privacy (the App Store listing's Privacy Policy URL).
 */
export default function PrivacyPolicyScreen() {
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
          title: 'Privacy Policy',
          headerLeft: mustAccept ? () => <Button label="Back" variant="ghost" size="sm" onPress={leave} /> : undefined,
        }}
      />

      <AppText variant="title" accessibilityRole="header" style={{ marginBottom: theme.space[2] }}>
        TeamIn Privacy Policy
      </AppText>
      <AppText variant="bodySmall" color="secondary" style={{ marginBottom: theme.space[6] }}>
        Last updated {PRIVACY_UPDATED}
      </AppText>

      <PolicySections sections={PRIVACY_POLICY} />

      <AppText
        variant="bodySmall"
        color="secondary"
        accessibilityRole="link"
        onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
        style={{ textDecorationLine: 'underline', marginBottom: theme.space[6] }}
      >
        Contact {SUPPORT_EMAIL}
      </AppText>

      <Button label={mustAccept || router.canGoBack() ? 'Back' : 'Open TeamIn'} variant="secondary" onPress={leave} style={{ marginBottom: theme.space[6] }} />
    </Screen>
  );
}
