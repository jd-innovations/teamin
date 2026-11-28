import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Card, Screen } from '@/components';
import { listDirectoryEntries, listPromoCodes, listUsers } from '@/lib/admin';
import { listAppeals, listSafetyQueue } from '@/lib/adminSafety';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

export default function AdminOverview() {
  const theme = useTheme();
  const { user } = useSession();
  const queue = useAsync(() => listSafetyQueue(false));
  const appeals = useAsync(listAppeals);
  const codes = useAsync(listPromoCodes);
  const users = useAsync(listUsers);
  const directory = useAsync(listDirectoryEntries);

  const openReports = queue.data?.length ?? null;
  const overdue = queue.data?.filter((r) => new Date(r.dueAt).getTime() < Date.now()).length ?? 0;
  const mine = queue.data?.filter((r) => r.assignedTo === user.id).length ?? 0;
  const openAppeals = appeals.data?.filter((a) => a.status === 'open').length ?? null;
  const visibleInDirectory = directory.data?.filter((e) => e.listed && e.adultConfirmed && !e.hiddenAt && !e.bannedAt).length ?? null;
  const hiddenInDirectory = directory.data?.filter((e) => e.hiddenAt).length ?? 0;
  const activeCodes = codes.data?.filter((c) => c.active).length ?? null;
  const bannedUsers = users.data?.filter((u) => u.bannedAt).length ?? null;

  const tiles: {
    href: '/admin/reports' | '/admin/appeals' | '/admin/codes' | '/admin/users' | '/admin/groups' | '/admin/listings' | '/admin/offers' | '/admin/directory';
    label: string;
    value: string;
    hint: string;
  }[] = [
    {
      href: '/admin/reports',
      label: 'Open reports',
      value: openReports === null ? '…' : String(openReports),
      hint: openReports ? `${overdue} overdue · ${mine} assigned to you` : 'The queue is clear',
    },
    { href: '/admin/appeals', label: 'Open appeals', value: openAppeals === null ? '…' : String(openAppeals), hint: 'Suspensions and bans' },
    ...(user.role === 'admin'
      ? [{ href: '/admin/codes' as const, label: 'Active codes', value: activeCodes === null ? '…' : String(activeCodes), hint: 'Promo codes users can redeem' }]
      : []),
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
