import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { AppText, Button, Card, Screen, TermsText } from '@/components';
import { haptics } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { TERMS_SUMMARY } from '@/lib/terms';
import { useTheme } from '@/theme';

/**
 * Shown to signed-in members who haven't accepted the current Terms and Community Guidelines
 * (docs/moderation-design.md, section 1). The root layout makes this the only reachable screen
 * until they agree; the database also refuses posts until then.
 */
export default function AcceptTermsScreen() {
  const theme = useTheme();
  const { acceptTerms, signOut } = useSession();
  const [busy, setBusy] = useState(false);
  // The full text opens here, not on another screen: this screen is a wall, so leaving it could strand people.
  const [showFull, setShowFull] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agree() {
    setBusy(true);
    setError(null);
    const result = await acceptTerms();
    setBusy(false);
    if (result.ok) haptics.success();
    else {
      haptics.error();
      setError(result.message);
    }
  }

  return (
    <Screen background="secondary" contentStyle={{ justifyContent: 'center' }}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={{ alignItems: 'center', gap: theme.space[3], marginBottom: theme.space[6] }}>
        <Ionicons name="shield-checkmark-outline" size={theme.space[9]} color={theme.color.icon.primary} />
        <AppText variant="title" align="center" accessibilityRole="header">
          Before you continue
        </AppText>
        <AppText color="secondary" align="center">
          TeamIn is for teammates, coaches and families. Please read and accept our Terms of Use and Community Guidelines.
        </AppText>
      </View>

      <Card style={{ gap: theme.space[4], marginBottom: theme.space[5] }}>
        {TERMS_SUMMARY.map((line) => (
          <View key={line} style={{ flexDirection: 'row', gap: theme.space[3] }}>
            <Ionicons name="checkmark-circle-outline" size={theme.space[6]} color={theme.color.icon.secondary} />
            <AppText style={{ flex: 1 }}>{line}</AppText>
          </View>
        ))}
        <Button
          label={showFull ? 'Hide the full terms' : 'Read the full terms'}
          variant="ghost"
          icon="document-text-outline"
          onPress={() => setShowFull((v) => !v)}
        />
      </Card>

      {showFull ? <TermsText /> : null}

      {error ? (
        <AppText variant="bodySmall" align="center" style={{ marginBottom: theme.space[3] }}>
          {error}
        </AppText>
      ) : null}
      <Button label="I agree" onPress={() => void agree()} loading={busy} />
      <Button label="Sign out" variant="ghost" onPress={() => void signOut()} disabled={busy} style={{ marginTop: theme.space[3] }} />
    </Screen>
  );
}
