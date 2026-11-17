import React, { useMemo } from 'react';
import { Pressable, ScrollView } from 'react-native';

import { haptics } from '@/lib/haptics';
import { toDateKey } from '@/lib/format';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface DateStripProps {
  /** Selected date, as a "yyyy-mm-dd" key (see lib/format toDateKey). */
  value: string;
  onChange: (dateKey: string) => void;
  /** How many days forward from today to show. */
  days?: number;
}

/** Horizontally scrolling day picker: weekday + date number, today's window forward. */
export function DateStrip({ value, onChange, days = 14 }: DateStripProps) {
  const theme = useTheme();

  const items = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      return {
        key: toDateKey(d.toISOString()),
        weekday: d.toLocaleDateString(undefined, { weekday: 'short' }),
        day: d.getDate(),
      };
    });
  }, [days]);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[5] }}>
      {items.map((item) => {
        const selected = item.key === value;
        return (
          <Pressable
            key={item.key}
            onPress={() => {
              haptics.selection();
              onChange(item.key);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={({ pressed }) => ({
              width: theme.space[10],
              paddingVertical: theme.space[3],
              alignItems: 'center',
              gap: theme.space[1],
              borderRadius: theme.radius.lg,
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
            <AppText variant="label" color={selected ? 'inverse' : 'secondary'}>
              {item.weekday}
            </AppText>
            <AppText variant="heading" color={selected ? 'inverse' : 'primary'}>
              {item.day}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
