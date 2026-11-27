import { Button, Host, Image } from '@expo/ui/swift-ui';
import { buttonStyle, frame, glassEffect } from '@expo/ui/swift-ui/modifiers';
import { requireOptionalNativeModule } from 'expo';
import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { useMessages } from '@/lib/messages';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { HeaderMessagesButton } from './HeaderMessagesButton';
import { MESSAGES_SF_SYMBOL } from './MessagesIcon';

// ExpoUI ships in builds from 1.0.2 on; older builds keep the plain header button.
const hasExpoUI = requireOptionalNativeModule('ExpoUI') !== null;

/**
 * Home has no navigation bar, so it can't use the native bar button the other tabs get (TabStack).
 * This draws the same thing in SwiftUI: a Liquid Glass circle with the `bubble.left` symbol, and
 * the unread count as a badge in the same colors as the native item badge.
 */
export function HomeMessagesButton() {
  const theme = useTheme();
  const router = useRouter();
  // Muted and archived chats don't count toward the badge.
  const { unreadTotal: unread } = useMessages();
  if (!hasExpoUI) return <HeaderMessagesButton />;

  return (
    <View accessible accessibilityRole="button" accessibilityLabel={unread > 0 ? `Messages, ${unread} unread` : 'Messages'} onAccessibilityTap={() => router.push('/messages')}>
      <Host matchContents colorScheme={theme.scheme}>
        {/* Same metrics as the native bar button: a 44 pt glass circle with a 20 pt symbol. */}
        <Button onPress={() => router.push('/messages')} modifiers={[buttonStyle('plain')]}>
          <Image
            systemName={MESSAGES_SF_SYMBOL}
            size={theme.space[6]}
            color={theme.color.icon.primary}
            modifiers={[
              frame({ width: theme.layout.minTouchTarget, height: theme.layout.minTouchTarget }),
              glassEffect({ glass: { variant: 'regular', interactive: true }, shape: 'circle' }),
            ]}
          />
        </Button>
      </Host>
      {unread > 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -theme.space[1],
            right: -theme.space[1],
            minWidth: theme.space[5],
            height: theme.space[5],
            paddingHorizontal: theme.space[1],
            borderRadius: theme.radius.full,
            backgroundColor: theme.color.surface.inverse,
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
  );
}
