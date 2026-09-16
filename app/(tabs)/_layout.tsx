import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, View } from 'react-native';

import { HeaderButton } from '@/components';
import { useTheme } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TABS: {
  name: string;
  title: string;
  icon: IconName;
  iconActive: IconName;
  addHref?: '/groups/create' | '/events/create' | '/listings/create';
  addLabel?: string;
  /** Me already surfaces Wallet and Settings itself, so it gets no header actions of its own. */
  hideHeaderActions?: boolean;
}[] = [
  { name: 'index', title: 'Home', icon: 'home-outline', iconActive: 'home' },
  { name: 'groups', title: 'Groups', icon: 'people-outline', iconActive: 'people', addHref: '/groups/create', addLabel: 'Create group' },
  { name: 'schedule', title: 'Schedule', icon: 'calendar-outline', iconActive: 'calendar', addHref: '/events/create', addLabel: 'New event' },
  { name: 'messages', title: 'Messages', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  // Marketplace's "add" action is a floating Sell button on the screen itself, not a header icon.
  { name: 'marketplace', title: 'Marketplace', icon: 'storefront-outline', iconActive: 'storefront' },
  { name: 'me', title: 'Me', icon: 'person-circle-outline', iconActive: 'person-circle', hideHeaderActions: true },
];

/**
 * Home, the four core areas, and Me. Bottom tab bar on iOS; on web the same
 * bar sits at the top under the header so it reads as site navigation.
 * Wallet and Settings are reachable from every tab's header except Me, which
 * folds both of those in as sections on the page itself.
 */
export default function TabsLayout() {
  const theme = useTheme();
  const isWeb = Platform.OS === 'web';

  return (
    <Tabs
      screenOptions={{
        tabBarPosition: isWeb ? 'top' : 'bottom',
        tabBarActiveTintColor: theme.color.nav.itemActive,
        tabBarInactiveTintColor: theme.color.nav.itemInactive,
        tabBarStyle: {
          backgroundColor: theme.color.nav.background,
          borderTopColor: theme.color.nav.border,
          borderBottomColor: theme.color.nav.border,
        },
        // Top bar on web is compact; put labels beside icons so it reads as site nav.
        tabBarLabelPosition: isWeb ? 'beside-icon' : 'below-icon',
        headerStyle: { backgroundColor: theme.color.nav.background },
        headerTintColor: theme.color.text.primary,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: theme.color.background.primary },
        headerRight: () => (
          <View style={{ flexDirection: 'row', paddingRight: theme.space[3] }}>
            <HeaderButton icon="wallet-outline" href="/wallet" accessibilityLabel="Wallet" />
            <HeaderButton icon="settings-outline" href="/settings" accessibilityLabel="Settings" />
          </View>
        ),
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? tab.iconActive : tab.icon} size={size} color={color} />
            ),
            // Tabs with a create action get a leading "+"; Wallet/Settings stay on every
            // tab except Me (which already contains both); everything else uses the
            // screenOptions default (Wallet + Settings only).
            ...(tab.hideHeaderActions
              ? { headerRight: () => null }
              : tab.addHref
                ? {
                    headerRight: () => (
                      <View style={{ flexDirection: 'row', paddingRight: theme.space[3] }}>
                        <HeaderButton icon="add" href={tab.addHref!} accessibilityLabel={tab.addLabel ?? 'Add'} />
                        <HeaderButton icon="wallet-outline" href="/wallet" accessibilityLabel="Wallet" />
                        <HeaderButton icon="settings-outline" href="/settings" accessibilityLabel="Settings" />
                      </View>
                    ),
                  }
                : null),
          }}
        />
      ))}
    </Tabs>
  );
}
