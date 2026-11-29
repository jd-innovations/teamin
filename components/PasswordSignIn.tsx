import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { PASSWORD_HINT, passwordProblem } from '@/lib/passwordRules';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { TextField } from './TextField';

const RESEND_SECONDS = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function PasswordField({ label, value, onChangeText, isNew, onSubmit }: { label: string; value: string; onChangeText: (v: string) => void; isNew: boolean; onSubmit?: () => void }) {
  const theme = useTheme();
  const [shown, setShown] = useState(false);
  return (
    <View style={{ gap: theme.space[1] }}>
      <TextField
        label={label}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={!shown}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={isNew ? 'new-password' : 'current-password'}
        textContentType={isNew ? 'newPassword' : 'password'}
        passwordRules={isNew ? 'minlength: 8; required: lower; required: digit;' : undefined}
        maxLength={72}
        returnKeyType="done"
        onSubmitEditing={onSubmit}
        hint={isNew ? PASSWORD_HINT : undefined}
      />
      <View style={{ alignItems: 'flex-start' }}>
        <Button label={shown ? 'Hide password' : 'Show password'} variant="ghost" size="sm" onPress={() => setShown((s) => !s)} />
      </View>
    </View>
  );
}

/**
 * Set a password with an emailed code (docs/password-sign-in-design.md): enter the email (fixed when signed in) and a
 * new password, get a code, enter it. Creates the account if there isn't one, resets a forgotten password, or adds a
 * password to an account that used codes or Apple.
 */
export function SetPasswordFlow({
  fixedEmail,
  submitLabel,
  onDone,
  disabled,
}: {
  /** The signed-in account's email (Me → Password). Omit on the sign-in screen. */
  fixedEmail?: string;
  submitLabel: string;
  onDone?: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const { sendEmailCode, setPasswordWithCode } = useSession();
  const [email, setEmail] = useState(fixedEmail ?? '');
  const [password, setPassword] = useState('');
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

  function fail(message: string) {
    haptics.error();
    setError(message);
  }

  async function send() {
    const address = (fixedEmail ?? email).trim();
    if (!EMAIL.test(address)) return fail('Enter a valid email address.');
    const problem = passwordProblem(password, address);
    if (problem) return fail(problem);
    setBusy(true);
    setError(null);
    const result = await sendEmailCode(address);
    setBusy(false);
    if (!result.ok) return fail(result.message);
    setSentTo(address);
    setCode('');
    setCooldown(RESEND_SECONDS);
  }

  async function finish() {
    if (!sentTo) return;
    if (!/^\d{6,10}$/.test(code.trim())) return fail('Enter the code from the email.');
    const problem = passwordProblem(password, sentTo);
    if (problem) return fail(problem);
    setBusy(true);
    setError(null);
    const result = await setPasswordWithCode(sentTo, code, password, !fixedEmail);
    setBusy(false);
    if (!result.ok) return fail(result.message);
    haptics.success();
    onDone?.();
    // On the sign-in screen the new session takes over from here.
  }

  if (!sentTo) {
    return (
      <View style={{ gap: theme.space[3] }}>
        {fixedEmail ? null : (
          <TextField
            label="Email"
            placeholder="you@example.com"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
          />
        )}
        <PasswordField label="New password" value={password} onChangeText={setPassword} isNew onSubmit={() => void send()} />
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        <Button label="Email me a code" onPress={() => void send()} loading={busy} disabled={disabled || !(fixedEmail ?? email).trim() || !password} />
      </View>
    );
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      <AppText variant="bodySmall" color="secondary">
        {`We sent a code to ${sentTo}. Enter it to save your password.`}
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
      />
      <PasswordField label="New password" value={password} onChangeText={setPassword} isNew onSubmit={() => void finish()} />
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      <Button label={submitLabel} onPress={() => void finish()} loading={busy} disabled={disabled || code.trim().length < 6 || !password} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {fixedEmail ? <View /> : <Button label="Use another email" variant="ghost" size="sm" onPress={() => setSentTo(null)} disabled={busy} />}
        <Button label={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'} variant="ghost" size="sm" onPress={() => void send()} disabled={busy || cooldown > 0} />
      </View>
    </View>
  );
}

/** Sign-in screen password section: sign in, or create an account / reset a forgotten password with a code. */
export function PasswordSignIn({ disabled }: { disabled: boolean }) {
  const theme = useTheme();
  const { signInWithPassword } = useSession();
  const [mode, setMode] = useState<'signin' | 'create' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    if (!EMAIL.test(email.trim()) || !password) {
      haptics.error();
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signInWithPassword(email, password);
    setBusy(false);
    if (!result.ok) {
      haptics.error();
      setError(result.message);
    }
  }

  if (mode !== 'signin') {
    return (
      <View style={{ gap: theme.space[3] }}>
        <AppText variant="bodyStrong">{mode === 'create' ? 'Create an account' : 'Reset your password'}</AppText>
        <AppText variant="bodySmall" color="secondary">
          {mode === 'create'
            ? 'Already use TeamIn with a code or Apple? Use the same email to add a password to that account.'
            : 'Choose a new password, then enter the code we email you.'}
        </AppText>
        <SetPasswordFlow key={mode} submitLabel={mode === 'create' ? 'Create account' : 'Save password and sign in'} disabled={disabled} />
        <Button label="Back to sign in" variant="ghost" size="sm" onPress={() => setMode('signin')} />
      </View>
    );
  }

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
        textContentType="username"
      />
      <PasswordField label="Password" value={password} onChangeText={setPassword} isNew={false} onSubmit={() => void signIn()} />
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      <Button label="Sign in" onPress={() => void signIn()} loading={busy} disabled={disabled || !email.trim() || !password} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Button label="Forgot password?" variant="ghost" size="sm" onPress={() => setMode('reset')} disabled={busy} />
        <Button label="Create an account" variant="ghost" size="sm" onPress={() => setMode('create')} disabled={busy} />
      </View>
    </View>
  );
}
