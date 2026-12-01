import React from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';

/** The small count on a header icon (Activity bell), in the same colors as the native bar button badge. */
export function IconCountBadge({ count, outlined = false }: { count: number; outlined?: boolean }) {
  const theme = useTheme();
  if (count <= 0) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -theme.space[1],
        right: outlined ? -theme.space[2] : -theme.space[1],
        minWidth: theme.space[5],
        height: theme.space[5],
        paddingHorizontal: theme.space[1],
        borderRadius: theme.radius.full,
        backgroundColor: theme.color.surface.inverse,
        borderWidth: outlined ? theme.borderWidth.thin : 0,
        borderColor: theme.color.background.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppText variant="caption" color="inverse">
        {count > 9 ? '9+' : count}
      </AppText>
    </View>
  );
}
