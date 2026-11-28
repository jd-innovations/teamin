import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { mfaErrorText, startEnrollment, verifyCode, type Enrollment } from '@/lib/adminAuth';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { QrCode } from './QrCode';
import { TextField } from './TextField';

export interface AdminMfaGateProps {
  /** 'enroll': set up an authenticator app. 'verify': enter a code from it. */
  mode: { kind: 'enroll' } | { kind: 'verify'; factorId: string };
  /** Why we're asking (first visit, idle lock). */
  reason?: string;
  onDone: () => void;
  onSignOut: () => void;
}

/** Two-step sign-in for the admin dashboard (docs/admin-foundation-design.md). */
export function AdminMfaGate({ mode, reason, onDone, onSignOut }: AdminMfaGateProps) {
  const theme = useTheme();
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);

  useEffect(() => {
    if (mode.kind !== 'enroll') return;
    let active = true;
    startEnrollment()
      .then((e) => active && setEnrollment(e))
      .catch(() => active && setError("Couldn't start setup. Refresh the page and try again."));
    return () => {
      active = false;
    };
  }, [mode.kind]);

  const factorId = mode.kind === 'verify' ? mode.factorId : enrollment?.factorId;

  async function submit() {
    if (!factorId || code.replace(/\D/g, '').length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      await verifyCode(factorId, code);
      haptics.success();
      onDone();
    } catch (e) {
      haptics.error();
      setError(mfaErrorText(e));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.space[5], backgroundColor: theme.color.background.secondary }}>
      <Card style={{ width: '100%', maxWidth: theme.layout.contentMaxWidth / 1.5, gap: theme.space[4] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <Ionicons name="shield-checkmark-outline" size={theme.space[7]} color={theme.color.icon.primary} />
          <AppText variant="heading" accessibilityRole="header">
            {mode.kind === 'enroll' ? 'Set up two-step sign-in' : 'Enter your code'}
          </AppText>
        </View>

        {reason ? <AppText color="secondary">{reason}</AppText> : null}

        {mode.kind === 'enroll' ? (
          <>
            <AppText color="secondary">
              The admin dashboard needs a second step. Scan this code with an authenticator app (Google Authenticator, 1Password, Microsoft
              Authenticator or the iPhone Passwords app), then enter the 6-digit code it shows.
            </AppText>
            {enrollment ? (
              <View style={{ alignItems: 'center', gap: theme.space[3] }}>
                <View style={{ padding: theme.space[3], backgroundColor: theme.color.qr.background, borderRadius: theme.radius.md }}>
                  <QrCode value={enrollment.uri} size={theme.space[11] * 3} accessibilityLabel="Authenticator setup code" />
                </View>
                <Button label={showSecret ? 'Hide setup key' : "Can't scan? Show the setup key"} variant="ghost" size="sm" onPress={() => setShowSecret((v) => !v)} />
                {showSecret ? (
                  <AppText variant="bodySmall" selectable style={{ letterSpacing: theme.space[1] / 2 }}>
                    {enrollment.secret}
                  </AppText>
                ) : null}
              </View>
            ) : error ? null : (
              <AppText color="tertiary">Preparing…</AppText>
            )}
          </>
        ) : (
          <AppText color="secondary">Open your authenticator app and enter the 6-digit code for TeamIn.</AppText>
        )}

        <TextField
          label="6-digit code"
          value={code}
          onChangeText={(t) => setCode(t.replace(/[^\d\s]/g, '').slice(0, 7))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          onSubmitEditing={() => void submit()}
          autoFocus
        />
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        <Button label={mode.kind === 'enroll' ? 'Turn on two-step sign-in' : 'Continue'} onPress={() => void submit()} loading={busy} disabled={!factorId || code.replace(/\D/g, '').length !== 6} />
        <Button label="Sign out" variant="ghost" onPress={onSignOut} disabled={busy} />
      </Card>
    </View>
  );
}
