import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Button, InvitePreviewCard, Logo, PasswordField, PhotoBackdrop, Screen, SetPasswordFlow, TextField } from '@/components';
import { useGoogleSignIn } from '@/lib/googleSignIn';
import { haptics } from '@/lib/haptics';
import { useInvitePreview, usePendingInviteCode } from '@/lib/invitePreview';
import { passwordProblem } from '@/lib/passwordRules';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

const RESEND_SECONDS = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GOOGLE_G = require('../assets/google-g.svg');
// Background for every sign-in step (a court at sunset), tinted per theme by PhotoBackdrop.
const COURT = require('../assets/backgrounds/court.webp');

type Mode = 'signin' | 'signup';
type Step = 'start' | 'code' | 'password' | 'reset' | 'addPassword';
type Result = { ok: true } | { ok: false; message: string };

/** Sign in with Apple / Google: an outlined button with the provider's mark (each brand's allowed style). */
function ProviderButton({ provider, label, onPress, busy, disabled }: { provider: 'apple' | 'google'; label: string; onPress: () => void; busy: boolean; disabled: boolean }) {
  const theme = useTheme();
  const action = theme.color.action.secondary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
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
 * email (a code first; a password on request). Sign up offers an optional password before entering the app. Both
 * modes create the account if it doesn't exist; they differ in wording and the optional password step.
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
  const { signInWithApple, signInWithGoogle, sendEmailCode, verifyEmailCode, verifySignUpCode, finishSignUp, signInWithPassword } = useSession();
  const [mode, setMode] = useState<Mode>('signin');
  const [step, setStep] = useState<Step>('start');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'apple' | 'google' | 'email' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const showGoogle = useGoogleSignIn();
  // An invite link opened while signed out (flow plan Batch D): show the team it's for.
  const pendingInvite = usePendingInviteCode();
  const invitePreview = useInvitePreview(pendingInvite);
  const invitedTo = invitePreview?.status === 'found' ? invitePreview : null;

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const signingUp = mode === 'signup';

  function go(next: Step) {
    setError(null);
    setStep(next);
  }

  function fail(message: string) {
    haptics.error();
    setError(message);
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

  async function sendCode() {
    if (!EMAIL.test(email.trim())) return fail('Enter a valid email address.');
    if (await run('email', () => sendEmailCode(email.trim()))) {
      setCode('');
      setCooldown(RESEND_SECONDS);
      go('code');
    }
  }

  async function submitCode() {
    if (!/^\d{6,10}$/.test(code.trim())) return fail('Enter the code from the email.');
    if (signingUp) {
      if (await run('email', () => verifySignUpCode(email, code))) {
        setPassword('');
        go('addPassword');
      }
      return;
    }
    // On success the session changes and the sign-in wall goes away on its own.
    await run('email', () => verifyEmailCode(email, code));
  }

  async function submitPassword() {
    if (!password) return fail('Enter your password.');
    await run('email', () => signInWithPassword(email, password));
  }

  async function savePassword(skip: boolean) {
    if (!skip) {
      const problem = passwordProblem(password, email);
      if (problem) return fail(problem);
    }
    await run('email', () => finishSignUp(skip ? null : password));
  }

  const errorText = error ? (
    <AppText variant="bodySmall" align="center" accessibilityLiveRegion="polite">
      {error}
    </AppText>
  ) : null;

  // The footer link sits on the darkened bottom of the photo: white with a soft shadow, in both themes.
  const footerShadow = { textShadowColor: theme.color.overlay, textShadowOffset: { width: 0, height: theme.borderWidth.thin }, textShadowRadius: theme.space[1] };

  if (step === 'start') {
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
          label={signingUp ? 'Sign up with Apple' : 'Sign in with Apple'}
          onPress={() => void run('apple', signInWithApple)}
          busy={busy === 'apple'}
          disabled={busy !== null}
        />
        {/* Placeholder until the Google provider is configured: always shown; before then a tap explains it isn't ready. */}
        <ProviderButton
          provider="google"
          label={signingUp ? 'Sign up with Google' : 'Sign in with Google'}
          onPress={() => (showGoogle ? void run('google', signInWithGoogle) : setError('Google sign-in is coming soon. Use Apple or email for now.'))}
          busy={busy === 'google'}
          disabled={busy !== null}
        />

        <Divider label={signingUp ? 'or sign up with email' : 'or sign in with email'} />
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
          onSubmitEditing={() => void sendCode()}
        />
        {errorText}
        {/* Never greyed out over the photo (it washed out); sendCode checks the address and says what's wrong. */}
        <Button label="Continue" onPress={() => void sendCode()} loading={busy === 'email'} disabled={busy !== null} />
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

  if (step === 'code') {
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
        <BackButton onPress={() => go('start')} />
        <StepTitle title="Check your email" subtitle={`Enter the 6-digit code we sent to ${email.trim()}.`} />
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
          onSubmitEditing={() => void submitCode()}
        />
        {errorText}
        <Button label="Continue" onPress={() => void submitCode()} loading={busy === 'email'} disabled={busy !== null || code.trim().length < 6} />
        {signingUp ? null : (
          <Button label="Use my password instead" variant="secondary" icon="lock-closed-outline" onPress={() => go('password')} disabled={busy !== null} />
        )}
        <Button label={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'} variant="ghost" onPress={() => void sendCode()} disabled={busy !== null || cooldown > 0} />
      </Screen>
    );
  }

  if (step === 'password') {
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
        <BackButton onPress={() => go('code')} />
        <StepTitle title="Enter your password" subtitle={email.trim()} />
        <PasswordField label="Password" value={password} onChangeText={setPassword} isNew={false} onSubmit={() => void submitPassword()} />
        {errorText}
        <Button label="Sign in" onPress={() => void submitPassword()} loading={busy === 'email'} disabled={busy !== null || !password} />
        <Button label="Forgot password?" variant="ghost" onPress={() => go('reset')} disabled={busy !== null} />
        <Button label="Email me a code instead" variant="secondary" icon="mail-outline" onPress={() => go('code')} disabled={busy !== null} />
      </Screen>
    );
  }

  if (step === 'reset') {
    return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
        <BackButton onPress={() => go('password')} />
        <StepTitle title="Reset your password" subtitle="Choose a new password, then enter the code we email you. Your other devices will be signed out." />
        <SetPasswordFlow fixedEmail={email.trim()} signInAfter submitLabel="Save password and sign in" />
      </Screen>
    );
  }

  // Sign up: an optional password before entering the app.
  return (
      <Screen background="none" contentStyle={{ flexGrow: 1, gap: theme.space[4] }}>
      <View style={{ alignItems: 'flex-end' }}>
        <Button label="Skip" variant="ghost" size="sm" onPress={() => void savePassword(true)} disabled={busy !== null} />
      </View>
      <StepTitle title="Add a password?" subtitle="Optional. You can always sign in with an email code instead, or add one later in Me." />
      <PasswordField label="Password" value={password} onChangeText={setPassword} isNew onSubmit={() => void savePassword(false)} />
      {errorText}
      <Button label="Save password" onPress={() => void savePassword(false)} loading={busy === 'email'} disabled={busy !== null || !password} />
    </Screen>
  );
}
