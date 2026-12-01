import { NativeTabs } from 'expo-router/unstable-native-tabs';
import React from 'react';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

/**
 * iOS: the native tab bar (Liquid Glass on iOS 26), with a monochrome tint.
 * Five tabs, which is what the system bar shows without a "More" tab.
 * Each tab is its own stack that supplies the header (see TabStack).
 * Tapping a tab gives a selection tick, like other pickers in the app (lib/haptics).
 */
export default function TabsLayout() {
  const theme = useTheme();

  return (
    <NativeTabs tintColor={theme.color.text.primary} minimizeBehavior="onScrollDown"
      screenListeners={{ tabPress: () => haptics.selection() }}>
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="groups">
        <NativeTabs.Trigger.Label>Groups</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="group" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="schedule">
        <NativeTabs.Trigger.Label>Schedule</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'calendar', selected: 'calendar' }} md="calendar_month" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="marketplace">
        <NativeTabs.Trigger.Label>Marketplace</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'storefront', selected: 'storefront.fill' }} md="storefront" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="me">
        <NativeTabs.Trigger.Label>Me</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
