import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Card, Screen } from '@/components';
import { listContentReports, listDirectoryEntries, listPromoCodes, listReports, listUsers } from '@/lib/admin';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

export default function AdminOverview() {
  const theme = useTheme();
  const reports = useAsync(listReports);
  const codes = useAsync(listPromoCodes);
  const users = useAsync(listUsers);
  const contentReports = useAsync(listContentReports);
  const directory = useAsync(listDirectoryEntries);

  const openReports =
    reports.data && contentReports.data
      ? reports.data.filter((r) => r.status === 'open').length + contentReports.data.filter((r) => r.status === 'open').length
      : null;
  const visibleInDirectory = directory.data?.filter((e) => e.listed && e.adultConfirmed && !e.hiddenAt && !e.bannedAt).length ?? null;
  const hiddenInDirectory = directory.data?.filter((e) => e.hiddenAt).length ?? 0;
  const activeCodes = codes.data?.filter((c) => c.active).length ?? null;
  const bannedUsers = users.data?.filter((u) => u.bannedAt).length ?? null;

  const tiles: {
    href: '/admin/reports' | '/admin/codes' | '/admin/users' | '/admin/groups' | '/admin/listings' | '/admin/offers' | '/admin/directory';
    label: string;
    value: string;
    hint: string;
  }[] = [
    { href: '/admin/reports', label: 'Open reports', value: openReports === null ? '…' : String(openReports), hint: 'Messages, listings and people' },
    { href: '/admin/codes', label: 'Active codes', value: activeCodes === null ? '…' : String(activeCodes), hint: 'Promo codes users can redeem' },
    { href: '/admin/users', label: 'Users', value: users.data ? String(users.data.length) : '…', hint: bannedUsers ? `${bannedUsers} banned` : 'None banned' },
    { href: '/admin/groups', label: 'Groups', value: '→', hint: 'Edit or remove groups' },
    { href: '/admin/listings', label: 'Marketplace', value: '→', hint: 'Remove listings' },
    { href: '/admin/offers', label: 'Offers', value: '→', hint: 'Price offers in marketplace chats' },
    {
      href: '/admin/directory',
      label: 'Directory',
      value: visibleInDirectory === null ? '…' : String(visibleInDirectory),
      hint: hiddenInDirectory ? `Listed · ${hiddenInDirectory} hidden` : 'Listed people',
    },
  ];

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Overview
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[6] }}>
        Moderation and wallet administration. Every action here is also enforced by database policies.
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[4] }}>
        {tiles.map((tile) => (
          <Link key={tile.href} href={tile.href} asChild>
            <Pressable accessibilityRole="link" style={{ flexGrow: 1, flexBasis: theme.layout.contentMaxWidth / 3 }}>
              {({ pressed }) => (
                <Card style={{ opacity: pressed ? theme.opacity.pressed : 1, gap: theme.space[1] }}>
                  <AppText variant="label" color="secondary">
                    {tile.label.toUpperCase()}
                  </AppText>
                  <AppText variant="display">{tile.value}</AppText>
                  <AppText variant="bodySmall" color="tertiary">
                    {tile.hint}
                  </AppText>
                </Card>
              )}
            </Pressable>
          </Link>
        ))}
      </View>
    </Screen>
  );
}
