import React from 'react';

import { AppText, Card, OptionList, Screen, type Option } from '@/components';
import { useSession } from '@/lib/session';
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
  const { user } = useSession();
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
          Mock session · sign-in arrives in Phase 8
        </AppText>
      </Card>

      <SectionTitle>Appearance</SectionTitle>
      <OptionList options={THEME_OPTIONS} value={themePref} onChange={setThemePref} />

      <SectionTitle style={{ marginTop: theme.space[7] }}>Text size</SectionTitle>
      <OptionList options={FONT_OPTIONS} value={fontPref} onChange={setFontPref} />
      <AppText variant="bodySmall" color="tertiary" style={{ marginTop: theme.space[3] }}>
        Large and Extra Large scale on top of your device text size.
      </AppText>
    </Screen>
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
