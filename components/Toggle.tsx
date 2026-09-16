import React from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

export interface ToggleProps {
  on: boolean;
}

/**
 * Token-styled switch visual (native Switch ignores theme colors on web).
 * Purely visual — wrap it in a Pressable with accessibilityRole="switch" for
 * the actual toggle behavior, as ReminderToggle and the push preference do.
 */
export function Toggle({ on }: ToggleProps) {
  const theme = useTheme();
  const height = theme.space[8];
  const width = theme.space[10] + theme.space[2];
  const inset = theme.space[1];
  const thumb = height - inset * 2;
  return (
    <View
      style={{
        width,
        height,
        borderRadius: theme.radius.full,
        backgroundColor: on ? theme.color.surface.inverse : theme.color.border.strong,
        justifyContent: 'center',
        padding: inset,
        alignItems: on ? 'flex-end' : 'flex-start',
      }}
    >
      <View style={{ width: thumb, height: thumb, borderRadius: theme.radius.full, backgroundColor: theme.color.background.primary }} />
    </View>
  );
}
