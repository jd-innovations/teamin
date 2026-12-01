import { Stack, useRouter, type Href } from 'expo-router';
import React from 'react';
import { Platform, View } from 'react-native';

import { useActivity } from '@/lib/activity';
import { useMessages } from '@/lib/messages';
import { useTheme } from '@/theme';

import { HeaderActivityButton } from './HeaderActivityButton';
import { HeaderButton } from './HeaderButton';
import { HeaderMessagesButton } from './HeaderMessagesButton';
import { MESSAGES_SF_SYMBOL } from './MessagesIcon';

export interface TabStackProps {
  title: string;
  /** Optional create action shown as a "+" next to Messages. */
  add?: { href: Href; label: string };
}

/**
 * The stack every tab lives in, so all five tabs share one header: a large
 * title on iOS, Activity and Messages top right with their unread badges, and a "+" where the
 * tab creates something. Detail screens push on the root stack above the tabs.
 *
 * iOS uses native bar button items, each with its own glass background and a gap
 * between them, so "+" and Messages are separate targets (a single custom view
 * puts both in one capsule, close enough to mis-tap). The unread count is the
 * native item badge. Web keeps the React buttons.
 */
export function TabStack({ title, add }: TabStackProps) {
  const theme = useTheme();
  const router = useRouter();
  // Muted and archived chats don't count toward the badge.
  const { unreadTotal: unread } = useMessages();
  const { unread: newActivity } = useActivity();

  return (
    <Stack
      screenOptions={{
        headerLargeTitle: true,
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerTintColor: theme.color.text.primary,
        headerTitleStyle: { color: theme.color.text.primary },
        headerLargeTitleStyle: { color: theme.color.text.primary },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: theme.color.background.primary },
        // On iOS a solid header color hides the large title (react-native-screens#3100), so only web sets one.
        ...(Platform.OS === 'web' ? { headerStyle: { backgroundColor: theme.color.nav.background } } : null),
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title,
          ...(Platform.OS === 'ios'
            ? {
                unstable_headerRightItems: () => [
                  ...(add
                    ? [
                        {
                          type: 'button' as const,
                          label: add.label,
                          accessibilityLabel: add.label,
                          icon: { type: 'sfSymbol' as const, name: 'plus' as const },
                          sharesBackground: false,
                          onPress: () => router.push(add.href),
                        },
                        { type: 'spacing' as const, spacing: theme.space[3] },
                      ]
                    : []),
                  {
                    type: 'button' as const,
                    label: 'Activity',
                    accessibilityLabel: newActivity > 0 ? `Activity, ${newActivity} new` : 'Activity',
                    icon: { type: 'sfSymbol' as const, name: 'bell' as const },
                    sharesBackground: false,
                    onPress: () => router.push('/activity'),
                    ...(newActivity > 0
                      ? {
                          badge: {
                            value: newActivity > 9 ? '9+' : String(newActivity),
                            style: { color: theme.color.text.inverse, backgroundColor: theme.color.surface.inverse },
                          },
                        }
                      : null),
                  },
                  { type: 'spacing' as const, spacing: theme.space[3] },
                  {
                    type: 'button' as const,
                    label: 'Messages',
                    accessibilityLabel: unread > 0 ? `Messages, ${unread} unread` : 'Messages',
                    icon: { type: 'sfSymbol' as const, name: MESSAGES_SF_SYMBOL },
                    sharesBackground: false,
                    onPress: () => router.push('/messages'),
                    ...(unread > 0
                      ? {
                          badge: {
                            value: unread > 9 ? '9+' : String(unread),
                            style: { color: theme.color.text.inverse, backgroundColor: theme.color.surface.inverse },
                          },
                        }
                      : null),
                  },
                ],
              }
            : null),
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {add ? <HeaderButton icon="add" href={add.href} accessibilityLabel={add.label} /> : null}
              <HeaderActivityButton />
              <HeaderMessagesButton />
            </View>
          ),
        }}
      />
    </Stack>
  );
}
