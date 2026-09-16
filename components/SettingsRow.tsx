import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface SettingsRowProps {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  /** Trailing value text, e.g. a toggle's current state in words. */
  value?: string;
  onPress?: () => void;
  showDivider?: boolean;
}

/** Icon + label + optional trailing value/chevron row, for a Card of settings links. */
export function SettingsRow({ icon, label, value, onPress, showDivider = true }: SettingsRowProps) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={value ? `${label}, ${value}` : label}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        paddingHorizontal: theme.space[5],
        paddingVertical: theme.space[4],
        minHeight: theme.layout.minTouchTarget,
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
        borderBottomWidth: showDivider ? theme.borderWidth.thin : 0,
        borderBottomColor: theme.color.border.subtle,
      })}
    >
      <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.secondary} />
      <AppText style={{ flex: 1 }}>{label}</AppText>
      {value ? (
        <AppText color="secondary" numberOfLines={1}>
          {value}
        </AppText>
      ) : null}
      {onPress ? <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} /> : null}
    </Pressable>
  );
}
