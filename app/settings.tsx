import { Link } from 'expo-router';
import React, { useState } from 'react';
import { Platform } from 'react-native';

import { AppText, Button, Card, OptionList, Screen, type Option } from '@/components';
import { useSession } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useFontScale, useTheme, useThemeContext, type FontScalePreference, type ThemePreference } from '@/theme';

const THEME_OPTIONS: Option<ThemePreference>[] = [
  { value: 'system', label: 'System', description: 'Follow the device appearance' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const FONT_OPTIONS: Option<FontScalePreference>[] = [
  { value: 'default', label: 'Default', description: 'Uses your device text size' },
  { value: 'large', label: 'Large' },
  { value: 'extraLarge', label: 'Extra Large' },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const { user, signOut } = useSession();
  const { preference: themePref, setPreference: setThemePref } = useThemeContext();
  const { preference: fontPref, setPreference: setFontPref } = useFontScale();

  return (
    <Screen background="secondary">
      <SectionTitle>Account</SectionTitle>
      <Card style={{ marginBottom: theme.space[7] }}>
        <AppText variant="bodyStrong">{user.displayName}</AppText>
        <AppText variant="bodySmall" color="secondary">
          {user.email}
        </AppText>
        <AppText variant="caption" color="tertiary" style={{ marginTop: theme.space[3] }}>
          {isSupabaseConfigured ? `Signed in with ${Platform.OS === 'web' ? 'Apple (web)' : 'Apple'}` : 'Mock session (no backend configured)'}
        </AppText>
        {isSupabaseConfigured ? <Button label="Sign out" variant="secondary" onPress={() => void signOut()} style={{ marginTop: theme.space[4] }} /> : null}
        {user.role === 'admin' && Platform.OS === 'web' ? (
          <Link href="/admin" asChild>
            <Button label="Open admin dashboard" variant="secondary" style={{ marginTop: theme.space[4] }} />
          </Link>
        ) : null}
      </Card>

      <SectionTitle>Appearance</SectionTitle>
      <OptionList options={THEME_OPTIONS} value={themePref} onChange={setThemePref} />

      <SectionTitle style={{ marginTop: theme.space[7] }}>Text size</SectionTitle>
      <OptionList options={FONT_OPTIONS} value={fontPref} onChange={setFontPref} />
      <AppText variant="bodySmall" color="tertiary" style={{ marginTop: theme.space[3] }}>
        Large and Extra Large scale on top of your device text size.
      </AppText>

      {isSupabaseConfigured ? <DeleteAccount /> : null}
    </Screen>
  );
}

/** App Store requirement: in-app account deletion with an explicit confirmation step. */
function DeleteAccount() {
  const theme = useTheme();
  const { deleteAccount } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <SectionTitle style={{ marginTop: theme.space[8] }}>Danger zone</SectionTitle>
      <Card style={{ gap: theme.space[3] }}>
        <AppText variant="bodySmall" color="secondary">
          Deleting your account removes your profile, memberships, responses and wallet. Your messages show as deleted. This cannot be undone.
        </AppText>
        {confirming ? (
          <>
            <Button
              label="Yes, delete my account"
              variant="destructive"
              loading={busy}
              onPress={async () => {
                setBusy(true);
                setError(null);
                const result = await deleteAccount();
                if (!result.ok) setError(result.message);
                setBusy(false);
              }}
            />
            <Button label="Keep my account" variant="ghost" onPress={() => setConfirming(false)} disabled={busy} />
          </>
        ) : (
          <Button label="Delete account" variant="ghost" onPress={() => setConfirming(true)} />
        )}
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      </Card>
    </>
  );
}

function SectionTitle({ children, style }: { children: string; style?: { marginTop?: number } }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3], ...style }}>
      {children.toUpperCase()}
    </AppText>
  );
}
