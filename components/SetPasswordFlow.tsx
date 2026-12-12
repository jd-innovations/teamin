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

export function PasswordField({
  label,
  value,
  onChangeText,
  isNew,
  onSubmit,
  initiallyShown = false,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  isNew: boolean;
  onSubmit?: () => void;
  /** Show the text as typed (choosing a new password), so a filled-in suggestion is obvious. */
  initiallyShown?: boolean;
}) {
  const theme = useTheme();
  const [shown, setShown] = useState(initiallyShown);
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
  signInAfter = !fixedEmail,
}: {
  /** The signed-in account's email (Me → Password). Omit on the sign-in screen. */
  fixedEmail?: string;
  submitLabel: string;
  onDone?: () => void;
  disabled?: boolean;
  /** Sign this device in with the new password afterwards (sign-in screen). Default: when no fixedEmail. */
  signInAfter?: boolean;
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
  // Accounts with two-step sign-in need the authenticator code before the password is saved.
  const [mfaCode, setMfaCode] = useState<string | null>(null);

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
    setMfaCode(null);
    setCooldown(RESEND_SECONDS);
  }

  async function finish() {
    if (!sentTo) return;
    if (!/^\d{6,10}$/.test(code.trim())) return fail('Enter the code from the email.');
    const problem = passwordProblem(password, sentTo);
    if (problem) return fail(problem);
    setBusy(true);
    setError(null);
    if (mfaCode !== null && !/^\d{6}$/.test(mfaCode.trim())) return fail('Enter the 6-digit code from your authenticator app.');
    const result = await setPasswordWithCode(sentTo, code, password, signInAfter, mfaCode ?? undefined);
    setBusy(false);
    if (!result.ok) {
      if (result.stage === 'mfa' && mfaCode === null) setMfaCode('');
      return fail(result.message);
    }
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
      {mfaCode !== null ? (
        <TextField
          label="Authenticator code"
          placeholder="123456"
          value={mfaCode}
          onChangeText={(v) => setMfaCode(v.replace(/\D/g, ''))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          onSubmitEditing={() => void finish()}
        />
      ) : null}
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      <Button label={submitLabel} onPress={() => void finish()} loading={busy} disabled={disabled || code.trim().length < 6 || !password} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {fixedEmail ? <View /> : <Button label="Use another email" variant="ghost" size="sm" onPress={() => setSentTo(null)} disabled={busy} />}
        <Button label={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'} variant="ghost" size="sm" onPress={() => void send()} disabled={busy || cooldown > 0} />
      </View>
    </View>
  );
}
