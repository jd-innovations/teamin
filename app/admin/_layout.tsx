import { Link, Stack, usePathname } from 'expo-router';
import React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { AppText, Card, Screen } from '@/components';
import { useSession } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useTheme } from '@/theme';

const NAV: {
  href: '/admin' | '/admin/codes' | '/admin/users' | '/admin/groups' | '/admin/listings' | '/admin/offers' | '/admin/directory' | '/admin/reports';
  label: string;
}[] = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/codes', label: 'Promo codes' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/groups', label: 'Groups' },
  { href: '/admin/listings', label: 'Marketplace' },
  { href: '/admin/offers', label: 'Offers' },
  { href: '/admin/directory', label: 'Directory' },
  { href: '/admin/reports', label: 'Reports' },
];

/**
 * Admin dashboard shell. Web-only and role-gated: the same routes exist in
 * the native bundle but render a "not available" card, and every data call
 * is also gated by app.is_admin() policies server-side.
 */
export default function AdminLayout() {
  const theme = useTheme();
  const { user } = useSession();
  const pathname = usePathname();

  const blocked =
    Platform.OS !== 'web'
      ? 'The admin dashboard is available on the web app only.'
      : user.role !== 'admin'
        ? 'You do not have access to the admin dashboard.'
        : !isSupabaseConfigured
          ? 'The admin dashboard needs a Supabase project configured.'
          : null;

  if (blocked) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Admin' }} />
        <Card>
          <AppText variant="heading">Not available</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            {blocked}
          </AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background.secondary }}>
      <Stack.Screen options={{ title: 'Admin dashboard' }} />
      <View style={{ borderBottomWidth: theme.borderWidth.thin, borderBottomColor: theme.color.nav.border, backgroundColor: theme.color.nav.background }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: theme.space[4], gap: theme.space[2] }}>
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link key={item.href} href={item.href} asChild>
                <Pressable
                  accessibilityRole="link"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => ({
                    paddingHorizontal: theme.space[4],
                    minHeight: theme.layout.minTouchTarget,
                    justifyContent: 'center',
                    borderBottomWidth: theme.borderWidth.thick,
                    borderBottomColor: active ? theme.color.nav.itemActive : 'transparent',
                    opacity: pressed ? theme.opacity.pressed : 1,
                  })}
                >
                  <AppText variant="label" color={active ? 'primary' : 'secondary'}>
                    {item.label}
                  </AppText>
                </Pressable>
              </Link>
            );
          })}
        </ScrollView>
      </View>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.color.background.secondary } }} />
    </View>
  );
}
