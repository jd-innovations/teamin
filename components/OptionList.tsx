import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface Option<T extends string> {
  value: T;
  label: string;
  description?: string;
}

export interface OptionListProps<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}

/**
 * Single-select list rendered as rows inside a Card, with a checkmark on the
 * active row. Used by Settings for the theme and font-size pickers.
 */
export function OptionList<T extends string>({ options, value, onChange }: OptionListProps<T>) {
  const theme = useTheme();

  return (
    <Card padded={false}>
      {options.map((option, index) => {
        const selected = option.value === value;
        const isLast = index === options.length - 1;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (!selected) haptics.selection();
              onChange(option.value);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: theme.layout.minTouchTarget,
              paddingHorizontal: theme.space[5],
              paddingVertical: theme.space[4],
              gap: theme.space[4],
              backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
              borderBottomWidth: isLast ? 0 : theme.borderWidth.thin,
              borderBottomColor: theme.color.border.subtle,
            })}
          >
            <View style={{ flex: 1 }}>
              <AppText>{option.label}</AppText>
              {option.description ? (
                <AppText variant="bodySmall" color="secondary">
                  {option.description}
                </AppText>
              ) : null}
            </View>
            <Ionicons
              name="checkmark"
              size={theme.space[6]}
              color={selected ? theme.color.icon.primary : 'transparent'}
              accessibilityElementsHidden
            />
          </Pressable>
        );
      })}
    </Card>
  );
}
