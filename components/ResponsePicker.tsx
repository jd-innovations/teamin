import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import type { EventResponseChoice } from '@/lib/events';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface ResponsePickerProps {
  value: EventResponseChoice | null;
  onChange: (value: EventResponseChoice) => void;
  disabled?: boolean;
}

const OPTIONS: { value: EventResponseChoice; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { value: 'yes', label: 'Going', icon: 'checkmark' },
  { value: 'maybe', label: 'Maybe', icon: 'help' },
  { value: 'no', label: 'Not going', icon: 'close' },
];

/** Three-way segmented control for availability. */
export function ResponsePicker({ value, onChange, disabled = false }: ResponsePickerProps) {
  const theme = useTheme();

  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        borderRadius: theme.radius.md,
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.default,
        overflow: 'hidden',
        opacity: disabled ? theme.opacity.disabled : 1,
      }}
    >
      {OPTIONS.map((opt, index) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            disabled={disabled}
            onPress={() => {
              haptics.selection();
              onChange(opt.value);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            style={({ pressed }) => ({
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: theme.space[2],
              minHeight: theme.layout.minTouchTarget,
              paddingHorizontal: theme.space[3],
              backgroundColor: selected
                ? theme.color.action.primary.background
                : pressed
                  ? theme.color.action.ghost.backgroundPressed
                  : theme.color.action.ghost.background,
              borderLeftWidth: index === 0 ? 0 : theme.borderWidth.thin,
              borderLeftColor: theme.color.border.default,
            })}
          >
            <Ionicons name={opt.icon} size={theme.space[5]} color={selected ? theme.color.icon.inverse : theme.color.icon.secondary} />
            <AppText variant="label" color={selected ? 'inverse' : 'primary'}>
              {opt.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
