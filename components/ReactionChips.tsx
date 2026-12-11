import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { Sheet } from './Sheet';

export interface ReactionEntry {
  userId: string;
  emoji: string;
}

interface Chip {
  emoji: string;
  count: number;
  mine: boolean;
}

function group(reactions: ReactionEntry[], myId: string): Chip[] {
  const map = new Map<string, Chip>();
  for (const r of reactions) {
    const chip = map.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
    chip.count += 1;
    if (r.userId === myId) chip.mine = true;
    map.set(r.emoji, chip);
  }
  return [...map.values()];
}

/**
 * Reaction counts under an announcement. Tap a chip to add or remove yours, long-press to see who reacted, and the
 * last chip opens the emoji bar (onAdd).
 */
export function ReactionChips({
  reactions,
  myId,
  onToggle,
  onAdd,
  onShowWho,
}: {
  reactions: ReactionEntry[];
  myId: string;
  onToggle: (emoji: string) => void;
  onAdd?: () => void;
  onShowWho?: () => void;
}) {
  const theme = useTheme();
  const chips = group(reactions, myId);
  if (chips.length === 0 && !onAdd) return null;

  const chipStyle = (mine: boolean, pressed: boolean) => ({
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.space[1],
    minHeight: theme.space[8],
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.full,
    borderWidth: theme.borderWidth.thin,
    borderColor: mine ? theme.color.border.focus : theme.color.border.default,
    backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
  });

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
      {chips.map((c) => (
        <Pressable
          key={c.emoji}
          accessibilityRole="button"
          accessibilityLabel={`${c.emoji} ${c.count}${c.mine ? ', you reacted' : ''}`}
          accessibilityHint={onShowWho ? 'Long press to see who reacted' : undefined}
          onPress={() => onToggle(c.emoji)}
          onLongPress={
            onShowWho
              ? () => {
                  haptics.press();
                  onShowWho();
                }
              : undefined
          }
          hitSlop={theme.space[1]}
          style={({ pressed }) => chipStyle(c.mine, pressed)}
        >
          <AppText variant="caption">{c.emoji}</AppText>
          <AppText variant="caption" color={c.mine ? 'primary' : 'secondary'}>
            {c.count}
          </AppText>
        </Pressable>
      ))}
      {onAdd ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a reaction"
          onPress={onAdd}
          hitSlop={theme.space[1]}
          style={({ pressed }) => chipStyle(false, pressed)}
        >
          <Ionicons name="happy-outline" size={theme.space[4]} color={theme.color.icon.secondary} />
          <AppText variant="caption" color="secondary">
            +
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Who reacted, all together or by emoji. Names come from the team roster. */
export function ReactionsWhoSheet({
  visible,
  reactions,
  myId,
  nameOf,
  avatarOf,
  onClose,
}: {
  visible: boolean;
  reactions: ReactionEntry[];
  myId: string;
  nameOf: (userId: string) => string;
  avatarOf: (userId: string) => string | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [filter, setFilter] = useState<string | null>(null);
  const chips = group(reactions, myId);
  const rows = reactions.filter((r) => filter === null || r.emoji === filter);
  // You first, then everyone else in the order they reacted.
  rows.sort((a, b) => (a.userId === myId ? -1 : 0) - (b.userId === myId ? -1 : 0));

  const tab = (key: string | null, label: string) => {
    const on = filter === key;
    return (
      <Pressable
        key={key ?? 'all'}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => {
          haptics.selection();
          setFilter(key);
        }}
        style={{
          minHeight: theme.space[8],
          paddingHorizontal: theme.space[3],
          borderRadius: theme.radius.full,
          justifyContent: 'center',
          backgroundColor: on ? theme.color.action.primary.background : theme.color.surface.sunken,
        }}
      >
        <AppText variant="label" color={on ? 'inverse' : 'secondary'}>
          {label}
        </AppText>
      </Pressable>
    );
  };

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        setFilter(null);
        onClose();
      }}
    >
      <AppText variant="heading">Reactions</AppText>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {tab(null, `All ${reactions.length}`)}
        {chips.map((c) => tab(c.emoji, `${c.emoji} ${c.count}`))}
      </View>
      <View>
        {rows.map((r, index) => (
          <View
            key={`${r.userId}-${r.emoji}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[3],
              minHeight: theme.layout.minTouchTarget + theme.space[2],
              borderBottomWidth: index < rows.length - 1 ? theme.borderWidth.thin : 0,
              borderBottomColor: theme.color.border.subtle,
            }}
          >
            <Avatar name={nameOf(r.userId)} uri={avatarOf(r.userId)} size="sm" />
            <AppText style={{ flex: 1 }} numberOfLines={1}>
              {r.userId === myId ? 'You' : nameOf(r.userId)}
            </AppText>
            <AppText variant="heading">{r.emoji}</AppText>
          </View>
        ))}
      </View>
    </Sheet>
  );
}
