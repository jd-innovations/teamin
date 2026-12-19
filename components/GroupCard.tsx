import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import type { GroupWithMembership } from '@/lib/groups';
import { sizedImageUrl } from '@/lib/imageSize';
import { teamTintOf } from '@/lib/teamTint';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { Card } from './Card';

export interface GroupCardProps {
  group: GroupWithMembership;
  /** Unread count for this group's chat, if any. Shows as a badge instead of the chevron. */
  unreadCount?: number;
}

/** Row card for the group list. Tapping opens the group detail. */
export function GroupCard({ group, unreadCount = 0 }: GroupCardProps) {
  const theme = useTheme();
  const memberLabel = `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`;
  const hasUnread = unreadCount > 0;

  return (
    <Link href={{ pathname: '/groups/[id]', params: { id: group.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${group.name}, ${group.sport}, ${memberLabel}${hasUnread ? `, ${unreadCount} unread` : ''}`}
      >
        {({ pressed }) => (
          <Card style={{ opacity: pressed ? theme.opacity.pressed : 1, flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
            {/* The team's cover photo when it has one, otherwise its initials on the team's own color. */}
            <Avatar
              name={group.name}
              uri={sizedImageUrl(group.coverImageUrl, 'avatar')}
              tint={teamTintOf(group.id, theme.color.teamTint)}
              size="md"
            />
            <View style={{ flex: 1, gap: theme.space[1] }}>
              {/* Two lines so a long team name reads in full on the Home and Groups lists. */}
              <AppText variant="subheading" numberOfLines={2}>
                {group.name}
              </AppText>
              <AppText variant="bodySmall" color="secondary">
                {group.sport} · {memberLabel}
              </AppText>
              {group.myRole === 'admin' || group.myRole === 'manager' ? (
                <AppText variant="caption" color="tertiary">
                  {group.myRole === 'admin' ? 'You are an admin' : 'You are a co-manager'}
                </AppText>
              ) : null}
            </View>
            {hasUnread ? (
              <View
                style={{
                  minWidth: theme.space[6],
                  height: theme.space[6],
                  paddingHorizontal: theme.space[2],
                  borderRadius: theme.radius.full,
                  backgroundColor: theme.color.surface.inverse,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppText variant="caption" color="inverse">
                  {unreadCount}
                </AppText>
              </View>
            ) : (
              <Ionicons name="chevron-forward" size={theme.space[6]} color={theme.color.icon.secondary} />
            )}
          </Card>
        )}
      </Pressable>
    </Link>
  );
}
