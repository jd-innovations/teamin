import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import type { GroupWithMembership } from '@/lib/groups';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface GroupCardProps {
  group: GroupWithMembership;
}

/** Row card for the group list. Tapping opens the group detail. */
export function GroupCard({ group }: GroupCardProps) {
  const theme = useTheme();
  const memberLabel = `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`;

  return (
    <Link href={{ pathname: '/groups/[id]', params: { id: group.id } }} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={`${group.name}, ${group.sport}, ${memberLabel}`}>
        {({ pressed }) => (
          <Card style={{ opacity: pressed ? theme.opacity.pressed : 1, flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
            <View style={{ flex: 1, gap: theme.space[1] }}>
              <AppText variant="subheading">{group.name}</AppText>
              <AppText variant="bodySmall" color="secondary">
                {group.sport} · {memberLabel}
              </AppText>
              {group.myRole === 'admin' ? (
                <AppText variant="caption" color="tertiary">
                  You are an admin
                </AppText>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={theme.space[6]} color={theme.color.icon.secondary} />
          </Card>
        )}
      </Pressable>
    </Link>
  );
}
