import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Button, InvitePreviewCard, Logo, PasswordField, PhotoBackdrop, Screen, TextField } from '@/components';
import { useGoogleSignIn } from '@/lib/googleSignIn';
import { haptics } from '@/lib/haptics';
import { useInvitePreview, usePendingInviteCode } from '@/lib/invitePreview';
import { passwordProblem, WRONG_PASSWORD_TEXT } from '@/lib/passwordRules';
import { useSession } from '@/lib/session';
import { storage } from '@/lib/storage';
import { useTheme } from '@/theme';

const RESEND_SECONDS = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GOOGLE_G = require('../assets/google-g.svg');
// Background for every sign-in step (a court at sunset), tinted per theme by PhotoBackdrop.
const COURT = require('../assets/backgrounds/court.webp');

type Mode = 'signin' | 'signup';
type Step = 'start' | 'password' | 'code' | 'resetEmail' | 'resetCode' | 'resetPassword' | 'about';
type SignInMethod = 'apple' | 'google' | 'password' | 'code';
/** This device's last way in (no email or secret), for the "Last used" tag. */
const LAST_METHOD_KEY = 'lastSignInMethod';
type Result = { ok: true } | { ok: false; message: string };

/** Sign in with Apple / Google: an outlined button with the provider's mark (each brand's allowed style). */
function ProviderButton({ provider, label, lastUsed, onPress, busy, disabled }: { provider: 'apple' | 'google'; label: string; lastUsed?: boolean; onPress: () => void; busy: boolean; disabled: boolean }) {
  const theme = useTheme();
  const action = theme.color.action.secondary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={lastUsed ? `${label}, last used` : label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space[3],
        paddingHorizontal: theme.space[5],
        minHeight: theme.layout.minTouchTarget + theme.space[3],
        borderRadius: theme.radius.lg,
        borderWidth: theme.borderWidth.thin,
        borderColor: action.border,
        backgroundColor: pressed ? action.backgroundPressed : action.background,
        opacity: disabled && !busy ? theme.opacity.disabled : 1,
      })}
    >
      {provider === 'apple' ? (
        <Ionicons name="logo-apple" size={theme.space[6]} color={theme.color.icon.primary} />
      ) : (
        <Image source={GOOGLE_G} style={{ width: theme.space[6], height: theme.space[6] }} contentFit="contain" accessibilityIgnoresInvertColors />
      )}
      <AppText variant="bodyStrong">{busy ? 'Signing in…' : label}</AppText>
      {lastUsed ? (
        <View
          style={{
            position: 'absolute',
            top: -theme.space[3],
            right: theme.space[3],
            paddingHorizontal: theme.space[2],
            paddingVertical: theme.space[0],
            borderRadius: theme.radius.full,
            backgroundColor: theme.color.action.primary.background,
          }}
        >
          <AppText variant="caption" color="inverse">
            Last used
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

function Divider({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3], marginVertical: theme.space[1] }}>
      <View style={{ flex: 1, height: theme.borderWidth.thin, backgroundColor: theme.color.border.strong }} />
      <AppText variant="bodySmall" color="secondary">
        {label}
      </AppText>
      <View style={{ flex: 1, height: theme.borderWidth.thin, backgroundColor: theme.color.border.strong }} />
    </View>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      hitSlop={theme.space[2]}
      style={{ width: theme.layout.minTouchTarget, height: theme.layout.minTouchTarget, justifyContent: 'center' }}
    >
      <Ionicons name="chevron-back" size={theme.space[7]} color={theme.color.icon.primary} />
    </Pressable>
  );
}

function StepTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2], marginBottom: theme.space[2] }}>
      <AppText variant="title">{title}</AppText>
      {subtitle ? <AppText color="secondary">{subtitle}</AppText> : null}
    </View>
  );
}

/**
 * Sign-in wall (docs/password-sign-in-design.md): Sign in, or Sign up from the link at the bottom. Apple, Google, or
 * email. Sign in asks for the password first and sends a code only on request (a code sent moments ago is reused);
 * forgot password is one screen (code + new password). Sign up: email, code, then name and an optional password.
 * No screen says whether an email has an account.
 */
export default function SignInScreen() {
  // One backdrop around every step, so the photo's slow zoom carries on rather than restarting at each step.
  return (
    <PhotoBackdrop source={COURT}>
      <SignInSteps />
    </PhotoBackdrop>
  );
}

function SignInSteps() {
  const theme = useTheme();
  const router = useRouter();
  const { signInWithApple, signInWithGoogle, sendEmailCode, verifyEmailCode, verifySignUpCode, finishSignUp, signInWithPassword, setPasswordWithCode, verifyResetCode } = useSession();
  const [mode, setMode] = useState<Mode>('signin');
  const [step, setStep] = useState<Step>('start');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'apple' | 'google' | 'email' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wrongPassword, setWrongPassword] = useState(false);
  // Accounts with two-step sign-in (admins) need their authenticator code before a new password is saved.
  const [mfaCode, setMfaCode] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  // The last code sent: asking again within the resend window reuses it instead of hitting Auth's rate limit.
  const lastCode = useRef<{ email: string; at: number } | null>(null);
  const [lastUsed, setLastUsed] = useState<SignInMethod | null>(null);
  const showGoogle = useGoogleSignIn();
  // An invite link opened while signed out (flow plan Batch D): show the team it's for.
  const pendingInvite = usePendingInviteCode();
  const invitePreview = useInvitePreview(pendingInvite);
  const invitedTo = invitePreview?.status === 'found' ? invitePreview : null;

  useEffect(() => {
    void storage.getItem(LAST_METHOD_KEY).then((v) => {
      if (v === 'apple' || v === 'google' || v === 'password' || v === 'code') setLastUsed(v);
    });
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const signingUp = mode === 'signup';
  const address = email.trim();

  function go(next: Step) {
    setError(null);
    setWrongPassword(false);
    setMfaCode(null);
    setStep(next);
  }

  function fail(message: string) {
    haptics.error();
    setError(message);
  }

  /** Remembered on this device only, so the start screen can point at the button used last time. */
  function remember(method: SignInMethod) {
    void storage.setItem(LAST_METHOD_KEY, method);
  }

  async function run(kind: 'apple' | 'google' | 'email', task: () => Promise<Result>): Promise<boolean> {
    setBusy(kind);
    setError(null);
    const result = await task();
    setBusy(null);
    if (!result.ok) {
      if (result.message) fail(result.message);
      return false;
    }
    return true;
  }

  async function provider(kind: 'apple' | 'google') {
    if (kind === 'google' && !showGoogle) return setError('Google sign-in isn’t available in this version. Use Apple or email.');
    if (await run(kind, kind === 'apple' ? signInWithApple : signInWithGoogle)) remember(kind);
  }

  /** Start → Continue. Sign in asks for the password first and sends nothing; Sign up needs a code. */
  function continueWithEmail() {
    if (!EMAIL.test(address)) return fail('Enter a valid email address.');
    if (signingUp) void requestCode('code');
    else {
      setPassword('');
      go('password');
    }
  }

  /** Sends a code, or reuses the one sent moments ago to this address (Auth allows one a minute). */
  async function requestCode(next: 'code' | 'resetCode', force = false) {
    const recent = lastCode.current;
    const fresh = recent && recent.email === address.toLowerCase() && Date.now() - recent.at < RESEND_SECONDS * 1000;
    if (fresh && !force) {
      setCode('');
      go(next);
      return;
    }
    if (await run('email', () => sendEmailCode(address))) {
      lastCode.current = { email: address.toLowerCase(), at: Date.now() };
      setCode('');
      setCooldown(RESEND_SECONDS);
      go(next);
    }
  }

  async function submitPassword() {
    if (!password) return fail('Enter your password.');
    setWrongPassword(false);
    setBusy('email');
    setError(null);
    const result = await signInWithPassword(address, password);
    setBusy(null);
    if (result.ok) return remember('password');
    haptics.error();
    if (result.message === WRONG_PASSWORD_TEXT) setWrongPassword(true);
    else setError(result.message);
  }

  async function submitCode() {
    if (!/^\d{6,10}$/.test(code.trim())) return fail('Enter the code from the email.');
    if (signingUp) {
      if (await run('email', () => verifySignUpCode(address, code))) {
        lastCode.current = null;
        setPassword('');
        go('about');
      }
      return;
    }
    // On success the session changes and the sign-in wall goes away on its own.
    if (await run('email', () => verifyEmailCode(address, code))) remember('code');
  }

  /** Forgot password, step 2: the code is checked before a password is chosen. */
  async function submitResetCode() {
    if (!/^\d{6,10}$/.test(code.trim())) return fail('Enter the code from the email.');
    if (await run('email', () => verifyResetCode(address, code))) {
      // A used code can't be reused: going back to Send code must send a new one.
      lastCode.current = null;
      setPassword('');
      setConfirm('');
      go('resetPassword');
    }
  }

  async function submitReset() {
    const problem = passwordProblem(password, address);
    if (problem) return fail(problem);
    if (password !== confirm) return fail('The two passwords don’t match.');
    if (mfaCode !== null && !/^\d{6}$/.test(mfaCode.trim())) return fail('Enter the 6-digit code from your authenticator app.');
    setBusy('email');
    setError(null);
    const result = await setPasswordWithCode(address, code, password, true, mfaCode ?? undefined);
    setBusy(null);
    if (result.ok) return remember('password');
    if (result.stage === 'mfa' && mfaCode === null) setMfaCode('');
    fail(result.message);
    // The verified code expired: start over from Send code.
    if (result.stage === 'code') {
      setCode('');
      setStep('resetEmail');
    }
  }

  async function createAccount() {
    if (!name.trim()) return fail('Enter your name.');
    if (password) {
      const problem = passwordProblem(password, address);
      if (problem) return fail(problem);
    }
    if (mfaCode !== null && !/^\d{6}$/.test(mfaCode.trim())) return fail('Enter the 6-digit code from your authenticator app.');
    setBusy('email');
    setError(null);
    const result = await finishSignUp(password || null, name, mfaCode ?? undefined);
    setBusy(null);
    if (result.ok) return remember(password ? 'password' : 'code');
    if (result.needsMfa && mfaCode === null) setMfaCode('');
    fail(result.message);
  }

  const errorText = error ? (
    <AppText variant="bodySmall" align="center" accessibilityLiveRegion="polite">
      {error}
    </AppText>
  ) : null;

  const resend = (next: 'code' | 'resetCode') => (
    <Button
      label={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
      variant="ghost"
      onPress={() => void requestCode(next, true)}
      disabled={busy !== null || cooldown > 0}
    />
  );

  // The footer link sits on the darkened bottom of the photo: white with a soft shadow, in both themes.
  const footerShadow = { textShadowColor: theme.color.overlay, textShadowOffset: { width: 0, height: theme.borderWidth.thin }, textShadowRadius: theme.space[1] };

  if (step === 'start') {
    const verb = signingUp ? 'Sign up' : 'Sign in';
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4], paddingTop: theme.space[7] }}>
        {/* Equal growing space above the form and above the footer centers the form on the screen; on a short
            screen both shrink to nothing and it starts at the top. */}
        <View style={{ flexGrow: 1 }} />
        {invitedTo ? (
          <InvitePreviewCard
            name={invitedTo.name}
            sport={invitedTo.sport}
            coverUrl={invitedTo.coverUrl}
            approveMembers={invitedTo.approveMembers}
            note={`${signingUp ? 'Create your account' : 'Sign in'} and we'll take you straight to it.`}
          />
        ) : null}
        <View style={{ alignItems: 'center', gap: theme.space[3], marginBottom: theme.space[3] }}>
          {invitedTo ? null : (
            <View style={{ marginBottom: theme.space[4] }}>
              <Logo shine shineEvery={1000} />
            </View>
          )}
          <AppText variant="title" align="center">
            {signingUp ? 'Create your account' : 'Welcome back'}
          </AppText>
          <AppText color="secondary" align="center">
            {signingUp ? 'Free for players, coaches and parents' : 'Sign in to TeamIn'}
          </AppText>
        </View>

        <ProviderButton
          provider="apple"
          label={`${verb} with Apple`}
          lastUsed={!signingUp && lastUsed === 'apple'}
          onPress={() => void provider('apple')}
          busy={busy === 'apple'}
          disabled={busy !== null}
        />
        <ProviderButton
          provider="google"
          label={`${verb} with Google`}
          lastUsed={!signingUp && lastUsed === 'google'}
          onPress={() => void provider('google')}
          busy={busy === 'google'}
          disabled={busy !== null}
        />

        <Divider label={`or ${verb.toLowerCase()} with email`} />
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
          returnKeyType="go"
          onSubmitEditing={continueWithEmail}
        />
        {errorText}
        {/* Never greyed out over the photo (it washed out); continueWithEmail checks the address and says what's wrong. */}
        <Button label="Continue" onPress={continueWithEmail} loading={busy === 'email'} disabled={busy !== null} />
        <AppText variant="caption" align="center">
          {`By ${signingUp ? 'signing up' : 'signing in'}, you agree to our `}
          <AppText variant="caption" accessibilityRole="link" onPress={() => router.push('/terms')} style={{ textDecorationLine: 'underline' }}>
            Terms of Use and Community Guidelines
          </AppText>
          {' and '}
          <AppText variant="caption" accessibilityRole="link" onPress={() => router.push('/privacy')} style={{ textDecorationLine: 'underline' }}>
            Privacy Policy
          </AppText>
          . There is no tolerance for objectionable content or abusive users.
        </AppText>

        <View style={{ flexGrow: 1 }} />
        <View
          style={{
            paddingTop: theme.space[4],
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <AppText color="onOverlay" style={footerShadow}>
            {signingUp ? 'Already have an account? ' : 'Don’t have an account? '}
          </AppText>
          <Pressable
            accessibilityRole="button"
            hitSlop={theme.space[3]}
            onPress={() => {
              haptics.selection();
              setError(null);
              setMode(signingUp ? 'signin' : 'signup');
            }}
          >
            <AppText variant="bodyStrong" color="onOverlay" style={{ ...footerShadow, textDecorationLine: 'underline' }}>
              {signingUp ? 'Sign in' : 'Sign up'}
            </AppText>
          </Pressable>
        </View>
      </Screen>
    );
  }

  if (step === 'password') {
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
        <BackButton onPress={() => go('start')} />
        <StepTitle title="Enter your password" />
        <EmailChip email={address} onChange={() => go('start')} />
        <PasswordField label="Password" value={password} onChangeText={setPassword} isNew={false} onSubmit={() => void submitPassword()} />
        {wrongPassword ? (
          <Notice title={WRONG_PASSWORD_TEXT}>If you usually sign in with Apple, Google or an emailed code, use that instead, or set a password.</Notice>
        ) : (
          errorText
        )}
        <Button label="Sign in" onPress={() => void submitPassword()} loading={busy === 'email'} disabled={busy !== null} />
        <Divider label="or" />
        <Button label="Email me a sign-in code" variant="secondary" icon="mail-outline" onPress={() => void requestCode('code')} disabled={busy !== null} />
        <Button
          label={wrongPassword ? 'Set a password' : 'Forgot password?'}
          variant="ghost"
          onPress={() => go('resetEmail')}
          disabled={busy !== null}
        />
      </Screen>
    );
  }

  if (step === 'code') {
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
        <BackButton onPress={() => go(signingUp ? 'start' : 'password')} />
        <StepTitle title="Check your email" subtitle={`Enter the 6-digit code we sent to ${address}.`} />
        <CodeField value={code} onChangeText={setCode} onSubmit={() => void submitCode()} />
        {errorText}
        <Button label={signingUp ? 'Continue' : 'Sign in'} onPress={() => void submitCode()} loading={busy === 'email'} disabled={busy !== null} />
        {resend('code')}
        {signingUp ? null : <Button label="Use my password instead" variant="ghost" onPress={() => go('password')} disabled={busy !== null} />}
      </Screen>
    );
  }

  if (step === 'resetEmail') {
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
        <BackButton onPress={() => go('password')} />
        <StepTitle title="Reset your password" subtitle="We’ll email you a 6-digit code to confirm it’s you." />
        <EmailChip email={address} onChange={() => go('start')} />
        {errorText}
        <Button label="Send code" onPress={() => void requestCode('resetCode')} loading={busy === 'email'} disabled={busy !== null} />
      </Screen>
    );
  }

  if (step === 'resetCode') {
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
        <BackButton onPress={() => go('resetEmail')} />
        <StepTitle title="Enter the code" subtitle={`We sent a 6-digit code to ${address}.`} />
        <CodeField value={code} onChangeText={setCode} onSubmit={() => void submitResetCode()} />
        {errorText}
        <Button label="Continue" onPress={() => void submitResetCode()} loading={busy === 'email'} disabled={busy !== null} />
        {resend('resetCode')}
      </Screen>
    );
  }

  if (step === 'resetPassword') {
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
        <BackButton onPress={() => go('resetEmail')} />
        <StepTitle title="Choose a new password" subtitle={`For ${address}. Other devices will be signed out.`} />
        <PasswordField label="New password" value={password} onChangeText={setPassword} isNew initiallyShown />
        <PasswordField label="Confirm new password" value={confirm} onChangeText={setConfirm} isNew initiallyShown onSubmit={() => void submitReset()} />
        {mfaCode !== null ? (
          <CodeField label="Authenticator code" value={mfaCode} onChangeText={setMfaCode} onSubmit={() => void submitReset()} />
        ) : null}
        {errorText}
        <Button label="Save and sign in" onPress={() => void submitReset()} loading={busy === 'email'} disabled={busy !== null} />
      </Screen>
    );
  }

  // Sign up, after the code: name and an optional password. No back button: the code is already used.
  return (
    <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4], paddingTop: theme.space[7] }}>
      <StepTitle title="Almost done" subtitle="Tell your team who you are." />
      <TextField
        label="Your name"
        placeholder="First and last name"
        value={name}
        onChangeText={setName}
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        maxLength={80}
        hint="Shown to your teams. You can change it in Me."
        returnKeyType="next"
      />
      <PasswordField label="Password (optional)" value={password} onChangeText={setPassword} isNew onSubmit={() => void createAccount()} />
      {mfaCode !== null ? (
        <CodeField label="Authenticator code" value={mfaCode} onChangeText={setMfaCode} onSubmit={() => void createAccount()} />
      ) : null}
      <AppText variant="caption" color="secondary">
        Skip it and sign in with an emailed code each time.
      </AppText>
      {errorText}
      <Button label="Create account" onPress={() => void createAccount()} loading={busy === 'email'} disabled={busy !== null} />
    </Screen>
  );
}

/** The address being signed in, with a way back to fix a typo. */
function EmailChip({ email, onChange }: { email: string; onChange: () => void }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingLeft: theme.space[4],
        borderRadius: theme.radius.md,
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.default,
        backgroundColor: theme.color.surface.card,
      }}
    >
      <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
        {email}
      </AppText>
      <Button label="Change" variant="ghost" size="sm" onPress={onChange} />
    </View>
  );
}

/** A short boxed message: a bold first line in the danger color, then what to do. */
function Notice({ title, children }: { title: string; children: string }) {
  const theme = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        gap: theme.space[1],
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        borderLeftWidth: theme.borderWidth.thick,
        borderLeftColor: theme.color.text.danger,
        backgroundColor: theme.color.surface.card,
      }}
    >
      <AppText variant="bodyStrong" color="danger">
        {title}
      </AppText>
      <AppText variant="bodySmall">{children}</AppText>
    </View>
  );
}

function CodeField({ label = 'Code', value, onChangeText, onSubmit }: { label?: string; value: string; onChangeText: (v: string) => void; onSubmit?: () => void }) {
  return (
    <TextField
      label={label}
      placeholder="123456"
      value={value}
      onChangeText={(v) => onChangeText(v.replace(/\D/g, ''))}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      maxLength={10}
      returnKeyType="done"
      onSubmitEditing={onSubmit}
    />
  );
}
