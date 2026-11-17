import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { darkTheme, lightTheme, useFontScale, useTheme, useThemeContext, type FontScalePreference, type ThemePreference } from '@/theme';

import { AppText } from './AppText';

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

const FONT_OPTIONS: { value: FontScalePreference; label: string; role: 'bodySmall' | 'body' | 'subheading' }[] = [
  { value: 'default', label: 'Default', role: 'bodySmall' },
  { value: 'large', label: 'Large', role: 'body' },
  { value: 'extraLarge', label: 'Extra Large', role: 'subheading' },
];

/** A tiny screen in each theme; System is split light | dark. */
function ThemePreview({ value }: { value: ThemePreference }) {
  const theme = useTheme();
  const halves = value === 'system' ? [lightTheme, darkTheme] : [value === 'dark' ? darkTheme : lightTheme];
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      {halves.map((t, i) => (
        <View key={i} style={{ flex: 1, backgroundColor: t.color.background.primary, padding: theme.space[2], gap: theme.space[1] }}>
          <View style={{ height: theme.space[1], width: '70%', borderRadius: theme.radius.full, backgroundColor: t.color.text.primary }} />
          <View style={{ height: theme.space[1], width: '45%', borderRadius: theme.radius.full, backgroundColor: t.color.text.secondary }} />
          <View style={{ flex: 1, borderRadius: theme.radius.sm, backgroundColor: t.color.surface.sunken }} />
        </View>
      ))}
    </View>
  );
}

function Option({ selected, label, accessibilityLabel, onPress, children }: { selected: boolean; label: string; accessibilityLabel: string; onPress: () => void; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={accessibilityLabel}
      onPress={() => {
        if (!selected) haptics.selection();
        onPress();
      }}
      style={{ flex: 1, alignItems: 'center', gap: theme.space[2] }}>
      <View
        style={{
          alignSelf: 'stretch',
          height: theme.space[10],
          borderRadius: theme.radius.md,
          overflow: 'hidden',
          borderWidth: selected ? theme.borderWidth.thick : theme.borderWidth.thin,
          borderColor: selected ? theme.color.border.strong : theme.color.border.default,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {children}
      </View>
      <AppText variant={selected ? 'bodyStrong' : 'bodySmall'} color={selected ? 'primary' : 'secondary'}>
        {label}
      </AppText>
    </Pressable>
  );
}

function Block({ icon, title, children }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ padding: theme.space[5], gap: theme.space[3], borderTopWidth: theme.borderWidth.thin, borderTopColor: theme.color.border.subtle }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
        <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.secondary} />
        <AppText>{title}</AppText>
      </View>
      {children}
    </View>
  );
}

/** Light / Dark / System as small previews, for a SettingsGroup. */
export function AppearancePicker() {
  const theme = useTheme();
  const { preference, setPreference } = useThemeContext();
  return (
    <Block icon="contrast-outline" title="Appearance">
      <View accessibilityRole="radiogroup" accessibilityLabel="Appearance" style={{ flexDirection: 'row', gap: theme.space[3] }}>
        {THEME_OPTIONS.map((o) => (
          <Option key={o.value} selected={preference === o.value} label={o.label} accessibilityLabel={o.value === 'system' ? 'System, follows your device' : o.label} onPress={() => setPreference(o.value)}>
            <ThemePreview value={o.value} />
          </Option>
        ))}
      </View>
    </Block>
  );
}

/** Default / Large / Extra Large, each shown as "Aa" at its size, for a SettingsGroup. */
export function TextSizePicker() {
  const theme = useTheme();
  const { preference, setPreference } = useFontScale();
  return (
    <Block icon="text-outline" title="Text size">
      <View accessibilityRole="radiogroup" accessibilityLabel="Text size" style={{ flexDirection: 'row', gap: theme.space[3] }}>
        {FONT_OPTIONS.map((o) => (
          <Option key={o.value} selected={preference === o.value} label={o.label} accessibilityLabel={o.value === 'default' ? 'Default, uses your device text size' : o.label} onPress={() => setPreference(o.value)}>
            <AppText variant={o.role}>Aa</AppText>
          </Option>
        ))}
      </View>
      <AppText variant="caption" color="tertiary">
        Large and Extra Large scale on top of your device text size.
      </AppText>
    </Block>
  );
}
