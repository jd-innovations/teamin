import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { haptics } from '@/lib/haptics';
import { toDateKey } from '@/lib/format';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { OptionList } from './OptionList';
import { Sheet } from './Sheet';

export interface DateStripProps {
  /** Selected date, as a "yyyy-mm-dd" key (see lib/format toDateKey). */
  value: string;
  onChange: (dateKey: string) => void;
  /** Days that get a dot (they have events), as "yyyy-mm-dd" keys. */
  marked?: ReadonlySet<string>;
  /** How many weeks forward from today can be shown. */
  weeks?: number;
}

interface Day {
  key: string;
  weekday: string;
  day: number;
  monthKey: string;
}

const monthKeyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/**
 * Schedule day picker: a month button ("Nov 2026 ⌄", opens a month list), a divider, then one week
 * of days filling the width, starting today. Swipe sideways for the next or previous week (web
 * uses the arrows beside the month); the selection moves by the same weekday. Days with events
 * show a dot.
 */
export function DateStrip({ value, onChange, marked, weeks = 53 }: DateStripProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [monthsOpen, setMonthsOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const shownPage = useRef(-1);

  const days = useMemo<Day[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Array.from({ length: weeks * 7 }, (_, i) => {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      return { key: toDateKey(d.toISOString()), weekday: d.toLocaleDateString(undefined, { weekday: 'short' }), day: d.getDate(), monthKey: monthKeyOf(d) };
    });
  }, [weeks]);

  const index = Math.max(0, days.findIndex((d) => d.key === value));
  const page = Math.floor(index / 7);
  const pages = Math.ceil(days.length / 7);

  const months = useMemo(() => {
    const seen = new Map<string, string>();
    for (const d of days) {
      if (seen.has(d.monthKey)) continue;
      const [y, m] = d.monthKey.split('-').map(Number);
      seen.set(d.monthKey, new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
    }
    return [...seen].map(([key, label]) => ({ value: key, label }));
  }, [days]);

  const [selY, selM] = days[index].monthKey.split('-').map(Number);
  const monthLabel = new Date(selY, selM - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });

  // Keep the visible week on the selected day (month picks, arrows, first layout).
  useEffect(() => {
    if (!width || page === shownPage.current) return;
    const first = shownPage.current === -1;
    shownPage.current = page;
    scrollRef.current?.scrollTo({ x: page * width, animated: !first });
  }, [page, width]);

  function select(i: number) {
    const next = days[Math.min(Math.max(i, 0), days.length - 1)];
    if (next.key === value) return;
    haptics.selection();
    onChange(next.key);
  }

  function onSwipeEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!width) return;
    const p = Math.round(e.nativeEvent.contentOffset.x / width);
    if (p === shownPage.current) return;
    const delta = p - shownPage.current;
    shownPage.current = p;
    select(index + delta * 7);
  }

  const pad = theme.space[5];
  const gap = theme.space[2];
  const cell = width ? (width - pad * 2 - gap * 6) / 7 : 0;
  const dot = theme.space[2] + theme.space[1];
  const web = Platform.OS === 'web';

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: pad, gap: theme.space[2] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Month: ${monthLabel}. Choose a month`}
          onPress={() => setMonthsOpen(true)}
          hitSlop={theme.space[3]}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: theme.space[2], opacity: pressed ? theme.opacity.disabled : 1 })}
        >
          <AppText variant="subheading">{monthLabel}</AppText>
          <Ionicons name="chevron-down" size={theme.space[6]} color={theme.color.icon.secondary} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {web ? (
          <>
            <ArrowButton label="Previous week" icon="chevron-back" disabled={page === 0} onPress={() => select(index - 7)} />
            <ArrowButton label="Next week" icon="chevron-forward" disabled={page >= pages - 1} onPress={() => select(index + 7)} />
          </>
        ) : null}
      </View>

      <View style={{ height: theme.borderWidth.hairline, backgroundColor: theme.color.border.default, marginHorizontal: pad, marginVertical: theme.space[4] }} />

      {width ? (
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          scrollEnabled={!web}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onSwipeEnd}
        >
          {Array.from({ length: pages }, (_, p) => (
            <View key={p} style={{ width, flexDirection: 'row', gap, paddingHorizontal: pad }}>
              {days.slice(p * 7, p * 7 + 7).map((item) => {
                const selected = item.key === value;
                const hasEvents = marked?.has(item.key) ?? false;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => select(days.indexOf(item))}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.weekday} ${item.day}${hasEvents ? ', has events' : ''}`}
                    accessibilityState={{ selected }}
                    style={({ pressed }) => ({
                      width: cell,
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
                    <AppText variant="label" color={selected ? 'inverse' : 'secondary'} numberOfLines={1}>
                      {item.weekday}
                    </AppText>
                    <AppText variant="heading" color={selected ? 'inverse' : 'primary'}>
                      {item.day}
                    </AppText>
                    <View
                      style={{
                        width: dot,
                        height: dot,
                        borderRadius: theme.radius.full,
                        backgroundColor: hasEvents ? (selected ? theme.color.icon.inverse : theme.color.icon.primary) : 'transparent',
                      }}
                    />
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>
      ) : null}

      <Sheet visible={monthsOpen} onClose={() => setMonthsOpen(false)}>
        <AppText variant="heading">Go to month</AppText>
        <ScrollView style={{ maxHeight: theme.space[11] * 6 }}>
          <OptionList
            options={months}
            value={days[index].monthKey}
            onChange={(monthKey) => {
              setMonthsOpen(false);
              // The current month jumps to today; later months to their 1st.
              select(days.findIndex((d) => d.monthKey === monthKey));
            }}
          />
        </ScrollView>
      </Sheet>
    </View>
  );
}

function ArrowButton({ label, icon, disabled, onPress }: { label: string; icon: 'chevron-back' | 'chevron-forward'; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: theme.layout.minTouchTarget,
        height: theme.layout.minTouchTarget,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.radius.full,
        opacity: disabled ? theme.opacity.disabled : 1,
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : 'transparent',
      })}
    >
      <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.primary} />
    </Pressable>
  );
}
