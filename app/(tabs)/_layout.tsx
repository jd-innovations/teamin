import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, View } from 'react-native';

import { HeaderButton } from '@/components';
import { useTheme } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: 'Groups', icon: 'people-outline', iconActive: 'people' },
  { name: 'schedule', title: 'Schedule', icon: 'calendar-outline', iconActive: 'calendar' },
  { name: 'messages', title: 'Messages', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  { name: 'marketplace', title: 'Marketplace', icon: 'storefront-outline', iconActive: 'storefront' },
];

/**
 * The four core areas. Bottom tab bar on iOS; on web the same bar sits at the
 * top under the header so it reads as site navigation. Wallet and Settings are
 * reachable from every tab's header rather than taking tab slots.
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
            // Groups tab gets its own leading action; Wallet/Settings stay on every tab.
            ...(tab.name === 'index'
              ? {
                  headerRight: () => (
                    <View style={{ flexDirection: 'row', paddingRight: theme.space[3] }}>
                      <HeaderButton icon="add" href="/groups/create" accessibilityLabel="Create group" />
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
