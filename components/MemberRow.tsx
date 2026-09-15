import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';

import type { GroupMember } from '@/lib/groups';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Avatar } from './Avatar';

export interface MemberRowProps {
  member: GroupMember;
  isCurrentUser?: boolean;
  /** Draws a divider under the row. */
  showDivider?: boolean;
  /** When set, the row is tappable (e.g. opens a direct message). */
  onPress?: () => void;
}

/** Roster row: avatar, name, role. Used inside an unpadded Card. */
export function MemberRow({ member, isCurrentUser = false, showDivider = true, onPress }: MemberRowProps) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${member.displayName}, ${member.role}${isCurrentUser ? ', you' : ''}${onPress ? '. Send a message' : ''}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        paddingHorizontal: theme.space[5],
        paddingVertical: theme.space[4],
        minHeight: theme.layout.minTouchTarget,
        borderBottomWidth: showDivider ? theme.borderWidth.thin : 0,
        borderBottomColor: theme.color.border.subtle,
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
      })}
    >
      <Avatar name={member.displayName} uri={member.avatarUrl} size="md" />
      <View style={{ flex: 1 }}>
        <AppText>
          {member.displayName}
          {isCurrentUser ? ' (you)' : ''}
        </AppText>
      </View>
      {member.role === 'admin' ? (
        <View
          style={{
            paddingHorizontal: theme.space[3],
            paddingVertical: theme.space[1],
            borderRadius: theme.radius.full,
            borderWidth: theme.borderWidth.thin,
            borderColor: theme.color.border.strong,
          }}
        >
          <AppText variant="caption" color="secondary">
            Admin
          </AppText>
        </View>
      ) : null}
      {onPress ? <Ionicons name="chatbubble-outline" size={theme.space[6]} color={theme.color.icon.secondary} /> : null}
    </Pressable>
  );
}
