import { Stack, type Href } from 'expo-router';
import React from 'react';
import { Platform, View } from 'react-native';

import { useTheme } from '@/theme';

import { HeaderButton } from './HeaderButton';
import { HeaderMessagesButton } from './HeaderMessagesButton';

export interface TabStackProps {
  title: string;
  /** Optional create action shown as a "+" next to Messages. */
  add?: { href: Href; label: string };
}

/**
 * The stack every tab lives in, so all five tabs share one header: a large
 * title on iOS, Messages top right with its unread badge, and a "+" where the
 * tab creates something. Detail screens push on the root stack above the tabs.
 */
export function TabStack({ title, add }: TabStackProps) {
  const theme = useTheme();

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
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {add ? <HeaderButton icon="add" href={add.href} accessibilityLabel={add.label} /> : null}
              <HeaderMessagesButton />
            </View>
          ),
        }}
      />
    </Stack>
  );
}
