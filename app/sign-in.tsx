import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Button, Card, PasswordSignIn, Screen, TextField } from '@/components';
import { haptics } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

const RESEND_SECONDS = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email code sign-in (docs/email-sign-in-design.md): enter an email, get a 6-digit code, type it in.
 * Works the same for new and existing accounts.
 */
function EmailCodeSignIn({ disabled }: { disabled: boolean }) {
  const theme = useTheme();
  const { sendEmailCode, verifyEmailCode } = useSession();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function send() {
    const address = email.trim();
    if (!EMAIL.test(address)) {
      haptics.error();
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await sendEmailCode(address);
    setBusy(false);
    if (!result.ok) {
      haptics.error();
      setError(result.message);
      return;
    }
    setSentTo(address);
    setCode('');
    setCooldown(RESEND_SECONDS);
  }

  async function verify() {
    if (!sentTo || !/^\d{6,10}$/.test(code.trim())) {
      haptics.error();
      setError('Enter the code from the email.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await verifyEmailCode(sentTo, code);
    setBusy(false);
    if (!result.ok) {
      haptics.error();
      setError(result.message);
    }
    // On success the session changes and the sign-in wall goes away on its own.
  }

  if (!sentTo) {
    return (
      <View style={{ gap: theme.space[3] }}>
        <TextField
          label="Email"
          placeholder="you@example.com"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={() => void send()}
        />
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        <Button label="Email me a code" variant="secondary" onPress={() => void send()} loading={busy} disabled={disabled || !email.trim()} />
      </View>
    );
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      <AppText variant="bodySmall" color="secondary">
        {`We sent a code to ${sentTo}. It expires in a few minutes.`}
      </AppText>
      <TextField
        label="Code"
        placeholder="123456"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={10}
        returnKeyType="done"
        onSubmitEditing={() => void verify()}
      />
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      <Button label="Sign in" onPress={() => void verify()} loading={busy} disabled={disabled || code.trim().length < 6} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Button label="Use another email" variant="ghost" size="sm" onPress={() => setSentTo(null)} disabled={busy} />
        <Button
          label={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
          variant="ghost"
          size="sm"
          onPress={() => void send()}
          disabled={busy || cooldown > 0}
        />
      </View>
    </View>
  );
}

/** Email code or password: two options side by side. */
function MethodSwitch({ value, onChange }: { value: 'code' | 'password'; onChange: (v: 'code' | 'password') => void }) {
  const theme = useTheme();
  const options: { id: 'code' | 'password'; label: string }[] = [
    { id: 'code', label: 'Email code' },
    { id: 'password', label: 'Password' },
  ];
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', padding: theme.space[1], gap: theme.space[1], borderRadius: theme.radius.md, backgroundColor: theme.color.surface.sunken }}
    >
      {options.map((o) => {
        const selected = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              haptics.selection();
              onChange(o.id);
            }}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: theme.layout.minTouchTarget - theme.space[2],
              borderRadius: theme.radius.sm,
              backgroundColor: selected ? theme.color.surface.elevated : 'transparent',
              borderWidth: theme.borderWidth.thin,
              borderColor: selected ? theme.color.border.subtle : 'transparent',
            }}
          >
            <AppText variant={selected ? 'bodyStrong' : 'body'} color={selected ? 'primary' : 'secondary'}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Sign-in wall: Sign in with Apple, a one-time code by email, or email + password
 * (docs/password-sign-in-design.md).
 */
export default function SignInScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { signInWithApple } = useSession();
  const [busy, setBusy] = useState<'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState<'code' | 'password'>('code');

  async function onApple() {
    setBusy('apple');
    setError(null);
    const result = await signInWithApple();
    if (!result.ok && result.message) setError(result.message);
    setBusy(null);
  }

  return (
    <Screen background="secondary" contentStyle={{ justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', marginBottom: theme.space[8], gap: theme.space[3] }}>
        <View style={{ width: theme.space[11], height: theme.space[11], borderRadius: theme.radius.xl, backgroundColor: theme.color.surface.inverse, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="people" size={theme.space[9]} color={theme.color.icon.inverse} />
        </View>
        <AppText variant="display" align="center">
          TeamIn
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

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <View style={{ flex: 1, height: theme.borderWidth.thin, backgroundColor: theme.color.border.subtle }} />
          <AppText variant="caption" color="tertiary">
            or
          </AppText>
          <View style={{ flex: 1, height: theme.borderWidth.thin, backgroundColor: theme.color.border.subtle }} />
        </View>
        <MethodSwitch value={method} onChange={setMethod} />
        {method === 'code' ? <EmailCodeSignIn disabled={busy !== null} /> : <PasswordSignIn disabled={busy !== null} />}

        <AppText variant="caption" color="tertiary" align="center">
          By continuing you agree to the{' '}
          <AppText variant="caption" color="secondary" accessibilityRole="link" onPress={() => router.push('/terms')} style={{ textDecorationLine: 'underline' }}>
            Terms of Use and Community Guidelines
          </AppText>
          {' '}and see our{' '}
          <AppText variant="caption" color="secondary" accessibilityRole="link" onPress={() => router.push('/privacy')} style={{ textDecorationLine: 'underline' }}>
            Privacy Policy
          </AppText>
          . There is no tolerance for objectionable content or abusive users.
        </AppText>
      </Card>

    </Screen>
  );
}
