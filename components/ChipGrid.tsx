import React from 'react';
import { Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface ChipGridProps {
  options: { value: string; label: string }[];
  /** Selected value(s). An array makes it multi-select. */
  value: string | string[];
  onChange: (value: string) => void;
}

/** Wrapping chips for lists too long for a radio list (sports, skills). Single- or multi-select. */
export function ChipGrid({ options, value, onChange }: ChipGridProps) {
  const theme = useTheme();
  const multi = Array.isArray(value);
  return (
    <View accessibilityRole={multi ? undefined : 'radiogroup'} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
      {options.map((o) => {
        const selected = multi ? value.includes(o.value) : o.value === value;
        return (
          <Pressable
            key={o.value || 'any'}
            accessibilityRole={multi ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: selected }}
            accessibilityLabel={o.label}
            onPress={() => {
              haptics.selection();
              onChange(o.value);
            }}
            style={{
              paddingHorizontal: theme.space[4],
              paddingVertical: theme.space[2],
              borderRadius: theme.radius.full,
              borderWidth: theme.borderWidth.thin,
              borderColor: selected ? theme.color.surface.inverse : theme.color.border.default,
              backgroundColor: selected ? theme.color.surface.inverse : theme.color.surface.card,
            }}
          >
            <AppText variant="bodySmall" color={selected ? 'inverse' : 'primary'}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
