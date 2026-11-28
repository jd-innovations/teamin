import { Stack, useRouter } from 'expo-router';
import React from 'react';
import { Linking } from 'react-native';

import { AppText, Button, Screen, TermsText } from '@/components';
import { useSession } from '@/lib/session';
import { SUPPORT_EMAIL, TERMS_UPDATED } from '@/lib/terms';
import { useTheme } from '@/theme';

/**
 * Terms of Use and Community Guidelines. Outside the sign-in wall, so it is also the public page at
 * https://jointeamin.com/terms (linked from the App Store listing, sign-in and Help & Support).
 * Always offers a way back: opened inside the app it can be the only screen above a wall.
 */
export default function TermsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { isSignedIn, termsAccepted } = useSession();
  // Signed in but not agreed yet: the accept screen is the only place to go, history or not.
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
          title: 'Terms & Guidelines',
          headerLeft: mustAccept
            ? () => <Button label="Back" variant="ghost" size="sm" onPress={leave} />
            : undefined,
        }}
      />

      <AppText variant="title" accessibilityRole="header" style={{ marginBottom: theme.space[2] }}>
        TeamIn Terms of Use and Community Guidelines
      </AppText>
      <AppText variant="bodySmall" color="secondary" style={{ marginBottom: theme.space[6] }}>
        Last updated {TERMS_UPDATED}
      </AppText>

      <TermsText />

      <AppText
        variant="bodySmall"
        color="secondary"
        accessibilityRole="link"
        onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
        style={{ textDecorationLine: 'underline', marginBottom: theme.space[6] }}
      >
        Contact {SUPPORT_EMAIL}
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

      <Button
        label={mustAccept || router.canGoBack() ? 'Back' : 'Open TeamIn'}
        variant="secondary"
        onPress={leave}
        style={{ marginBottom: theme.space[6] }}
      />
    </Screen>
  );
}
