import { Button, HStack, Host, Image } from '@expo/ui/swift-ui';
import { accessibilityLabel, buttonStyle, frame, glassEffect } from '@expo/ui/swift-ui/modifiers';
import { requireOptionalNativeModule } from 'expo';
import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { useActivity } from '@/lib/activity';
import { useMessages } from '@/lib/messages';
import { useTheme } from '@/theme';

import { HeaderActivityButton } from './HeaderActivityButton';
import { HeaderMessagesButton } from './HeaderMessagesButton';
import { IconCountBadge } from './IconCountBadge';
import { MESSAGES_SF_SYMBOL } from './MessagesIcon';

// ExpoUI ships in builds from 1.0.2 on; older builds keep the plain header buttons.
const hasExpoUI = requireOptionalNativeModule('ExpoUI') !== null;

/**
 * Home has no navigation bar, so it can't use the native bar buttons the other tabs get (TabStack). This draws the
 * same pair in SwiftUI: the `bell` and `bubble.left` symbols as two buttons sharing one Liquid Glass capsule, like the
 * shared background of the bar items, with each unread count as a badge in the native badge colors.
 */
export function HomeHeaderActions() {
  const theme = useTheme();
  const router = useRouter();
  const { unread: newActivity } = useActivity();
  // Muted and archived chats don't count toward the badge.
  const { unreadTotal: unread } = useMessages();
  const size = theme.layout.minTouchTarget;

  if (!hasExpoUI) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <HeaderActivityButton />
        <HeaderMessagesButton />
      </View>
    );
  }

  const item = (symbol: string, label: string, onPress: () => void) => (
    <Button onPress={onPress} modifiers={[buttonStyle('plain'), accessibilityLabel(label)]}>
      <Image systemName={symbol as never} size={theme.space[6]} color={theme.color.icon.primary} modifiers={[frame({ width: size, height: size })]} />
    </Button>
  );

  return (
    <View>
      <Host matchContents colorScheme={theme.scheme}>
        <HStack spacing={theme.space[1]} modifiers={[glassEffect({ glass: { variant: 'regular', interactive: true }, shape: 'capsule' })]}>
          {item('bell', newActivity > 0 ? `Activity, ${newActivity} new` : 'Activity', () => router.push('/activity'))}
          {item(MESSAGES_SF_SYMBOL, unread > 0 ? `Messages, ${unread} unread` : 'Messages', () => router.push('/messages'))}
        </HStack>
      </Host>
      {/* Badges sit on the top right of each symbol: the bell's on the first half, Messages' at the end. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: size, height: size }}>
        <IconCountBadge count={newActivity} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, width: size, height: size }}>
        <IconCountBadge count={unread} />
      </View>
    </View>
  );
}
