import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { useActivity } from '@/lib/activity';
import { useTheme } from '@/theme';

import { IconCountBadge } from './IconCountBadge';

/**
 * Header bell that opens Activity (docs/activity-design.md), with the unread count. Web and older iOS builds; iOS tab
 * headers use a native bar button (TabStack) and Home a SwiftUI capsule (HomeHeaderActions.ios.tsx).
 */
export function HeaderActivityButton() {
  const theme = useTheme();
  const router = useRouter();
  const { unread } = useActivity();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Activity, ${unread} new` : 'Activity'}
      onPress={() => router.push('/activity')}
      hitSlop={theme.space[3]}
      style={{ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' }}
    >
      <View>
        <Ionicons name="notifications-outline" size={theme.space[7]} color={theme.color.icon.primary} />
        <IconCountBadge count={unread} outlined />
      </View>
    </Pressable>
  );
}
