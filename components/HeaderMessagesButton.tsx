import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { useMessages } from '@/lib/messages';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

/**
 * Header shortcut to Messages with the unread count, shown top right on every
 * main tab screen so chat is always one tap away.
 */
export function HeaderMessagesButton() {
  const theme = useTheme();
  const { conversations } = useMessages();
  const unread = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

  return (
    <Link href="/messages" asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread > 0 ? `Messages, ${unread} unread` : 'Messages'}
        hitSlop={theme.space[3]}
        style={{ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' }}
      >
        <View>
          <Ionicons name="chatbubble-outline" size={theme.space[7]} color={theme.color.icon.primary} />
          {unread > 0 ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -theme.space[1],
                right: -theme.space[2],
                minWidth: theme.space[5],
                height: theme.space[5],
                paddingHorizontal: theme.space[1],
                borderRadius: theme.radius.full,
                backgroundColor: theme.color.surface.inverse,
                borderWidth: theme.borderWidth.thin,
                borderColor: theme.color.background.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText variant="caption" color="inverse">
                {unread > 9 ? '9+' : unread}
              </AppText>
            </View>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}
