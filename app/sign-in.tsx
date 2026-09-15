import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { AppText, Button, Card, Screen, TextField } from '@/components';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

/**
 * Sign-in wall. Sign in with Apple is the only production method (PRD 5.8).
 * The email/password form is a development aid hidden in release builds.
 */
export default function SignInScreen() {
  const theme = useTheme();
  const { signInWithApple, signInWithPassword } = useSession();
  const [busy, setBusy] = useState<'apple' | 'password' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDev, setShowDev] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function onApple() {
    setBusy('apple');
    setError(null);
    const result = await signInWithApple();
    if (!result.ok && result.message) setError(result.message);
    setBusy(null);
  }

  async function onPassword() {
    setBusy('password');
    setError(null);
    const result = await signInWithPassword(email.trim(), password);
    if (!result.ok) setError(result.message);
    setBusy(null);
  }

  return (
    <Screen background="secondary" contentStyle={{ justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', marginBottom: theme.space[8], gap: theme.space[3] }}>
        <View style={{ width: theme.space[11], height: theme.space[11], borderRadius: theme.radius.xl, backgroundColor: theme.color.surface.inverse, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="people" size={theme.space[9]} color={theme.color.icon.inverse} />
        </View>
        <AppText variant="display" align="center">
          Team Joined
        </AppText>
        <AppText color="secondary" align="center">
          Groups, schedules, chat and gear for your team.
        </AppText>
      </View>

      <Card style={{ gap: theme.space[4] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign in with Apple"
          onPress={() => void onApple()}
          disabled={busy !== null}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.space[3],
            minHeight: theme.layout.minTouchTarget + theme.space[2],
            borderRadius: theme.radius.md,
            backgroundColor: pressed ? theme.color.action.primary.backgroundPressed : theme.color.action.primary.background,
            opacity: busy !== null ? theme.opacity.disabled : 1,
          })}
        >
          <Ionicons name="logo-apple" size={theme.space[7]} color={theme.color.icon.inverse} />
          <AppText variant="bodyStrong" color="inverse">
            {busy === 'apple' ? 'Signing in…' : 'Sign in with Apple'}
          </AppText>
        </Pressable>
        {error ? (
          <AppText variant="bodySmall" align="center">
            {error}
          </AppText>
        ) : null}
        <AppText variant="caption" color="tertiary" align="center">
          By continuing you agree to keep it respectful. Reports go to Team Joined moderators.
        </AppText>
      </Card>

      {__DEV__ ? (
        <View style={{ marginTop: theme.space[6] }}>
          {showDev ? (
            <Card style={{ gap: theme.space[4] }}>
              <AppText variant="label" color="secondary">
                DEVELOPMENT SIGN-IN
              </AppText>
              <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
              <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry />
              <Button label="Sign in" variant="secondary" onPress={() => void onPassword()} loading={busy === 'password'} disabled={!email || !password} />
            </Card>
          ) : (
            <Button label={`Developer sign-in (${Platform.OS})`} variant="ghost" onPress={() => setShowDev(true)} />
          )}
        </View>
      ) : null}
    </Screen>
  );
}
