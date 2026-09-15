import React from 'react';
import { View } from 'react-native';

import type { EventKind } from '@/lib/events';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

const LABEL: Record<EventKind, string> = { practice: 'Practice', game: 'Game', social: 'Social' };

export interface EventKindBadgeProps {
  kind: EventKind;
}

/** Small bordered tag naming the event type. Monochrome by design; distinguished by border weight, not color. */
export function EventKindBadge({ kind }: EventKindBadgeProps) {
  const theme = useTheme();
  const emphasized = kind !== 'practice';

  return (
    <View
      style={{
        paddingHorizontal: theme.space[3],
        paddingVertical: theme.space[1],
        borderRadius: theme.radius.sm,
        borderWidth: theme.borderWidth.thin,
        borderColor: emphasized ? theme.color.border.focus : theme.color.border.default,
        backgroundColor: emphasized ? theme.color.surface.inverse : 'transparent',
      }}
    >
      <AppText variant="caption" color={emphasized ? 'inverse' : 'secondary'}>
        {LABEL[kind].toUpperCase()}
      </AppText>
    </View>
  );
}
