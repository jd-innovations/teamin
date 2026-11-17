import React from 'react';
import { Pressable, ScrollView } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface ChipCategory {
  id: string;
  name: string;
}

export interface CategoryChipsProps {
  categories: ChipCategory[];
  value: string | null;
  onChange: (categoryId: string | null) => void;
}

/** Horizontal single-select filter chip row with an "All" option. Used for marketplace categories and group sports. */
export function CategoryChips({ categories, value, onChange }: CategoryChipsProps) {
  const theme = useTheme();
  const items: { id: string | null; name: string }[] = [{ id: null, name: 'All' }, ...categories];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[5] }}>
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <Pressable
            key={item.id ?? 'all'}
            onPress={() => {
              haptics.selection();
              onChange(item.id);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={({ pressed }) => ({
              paddingHorizontal: theme.space[4],
              minHeight: theme.space[8] + theme.space[2],
              justifyContent: 'center',
              borderRadius: theme.radius.full,
              borderWidth: theme.borderWidth.thin,
              borderColor: selected ? theme.color.action.primary.background : theme.color.action.secondary.border,
              backgroundColor: selected
                ? pressed
                  ? theme.color.action.primary.backgroundPressed
                  : theme.color.action.primary.background
                : pressed
                  ? theme.color.action.secondary.backgroundPressed
                  : theme.color.action.secondary.background,
            })}
          >
            <AppText variant="label" color={selected ? 'inverse' : 'primary'}>
              {item.name}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
