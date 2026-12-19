import React from 'react';
import { View } from 'react-native';

import type { EventKind } from '@/lib/events';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

const LABEL: Record<EventKind, string> = { practice: 'Practice', game: 'Game', social: 'Social' };

export interface EventKindBadgeProps {
  kind: EventKind;
}

/** Small tag naming the event type, tinted per kind: game green, practice orange, social blue (`color.eventKind`). */
export function EventKindBadge({ kind }: EventKindBadgeProps) {
  const theme = useTheme();
  const tint = theme.color.eventKind[kind];

  return (
    <View
      style={{
        paddingHorizontal: theme.space[3],
        paddingVertical: theme.space[1],
        borderRadius: theme.radius.sm,
        backgroundColor: tint.fill,
      }}
    >
      <AppText variant="caption" tint={tint.text}>
        {LABEL[kind].toUpperCase()}
      </AppText>
    </View>
  );
}
