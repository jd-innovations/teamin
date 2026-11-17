import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, useWindowDimensions } from 'react-native';

import { useTheme } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: '(home)', title: 'Home', icon: 'home-outline', iconActive: 'home' },
  { name: 'groups', title: 'Groups', icon: 'people-outline', iconActive: 'people' },
  { name: 'schedule', title: 'Schedule', icon: 'calendar-outline', iconActive: 'calendar' },
  { name: 'marketplace', title: 'Marketplace', icon: 'storefront-outline', iconActive: 'storefront' },
  { name: 'me', title: 'Me', icon: 'person-circle-outline', iconActive: 'person-circle' },
];

/**
 * Web and default tab bar (iOS uses _layout.ios.tsx with the native bar).
 * Bottom bar on narrow windows, a left sidebar on wide web windows. Each tab
 * is its own stack (see TabStack) that supplies the header, so the tab
 * navigator shows none.
 */
export default function TabsLayout() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const sidebar = Platform.OS === 'web' && width >= theme.layout.sidebarBreakpoint;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: sidebar ? 'left' : 'bottom',
        tabBarActiveTintColor: theme.color.nav.itemActive,
        tabBarInactiveTintColor: theme.color.nav.itemInactive,
        tabBarStyle: {
          backgroundColor: theme.color.nav.background,
          borderTopColor: theme.color.nav.border,
          borderBottomColor: theme.color.nav.border,
          borderRightColor: theme.color.nav.border,
        },
        tabBarLabelPosition: sidebar ? 'beside-icon' : 'below-icon',
        sceneStyle: { backgroundColor: theme.color.background.primary },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? tab.iconActive : tab.icon} size={size} color={color} />,
          }}
        />
      ))}
    </Tabs>
  );
}
