import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import type { Conversation } from '@/lib/messages';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Avatar } from './Avatar';

export interface ConversationRowProps {
  conversation: Conversation;
  showDivider: boolean;
}

function relativeTime(iso: string | null): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Inbox row: avatar, title, last message preview, unread badge. */
export function ConversationRow({ conversation, showDivider }: ConversationRowProps) {
  const theme = useTheme();
  const unread = conversation.unreadCount > 0;
  const preview = conversation.lastMessageBody
    ? `${conversation.lastMessageSender ? conversation.lastMessageSender.split(' ')[0] + ': ' : ''}${conversation.lastMessageBody}`
    : 'No messages yet';

  return (
    <Link href={{ pathname: '/conversations/[id]', params: { id: conversation.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${conversation.title}${unread ? `, ${conversation.unreadCount} unread` : ''}. ${preview}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[4],
          paddingHorizontal: theme.space[5],
          paddingVertical: theme.space[4],
          backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
          borderBottomWidth: showDivider ? theme.borderWidth.thin : 0,
          borderBottomColor: theme.color.border.subtle,
        })}
      >
        <Avatar name={conversation.title} size="md" />
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[3] }}>
            <AppText variant={unread ? 'bodyStrong' : 'body'} style={{ flex: 1 }} numberOfLines={1}>
              {conversation.title}
            </AppText>
            <AppText variant="caption" color="tertiary">
              {relativeTime(conversation.lastMessageAt)}
            </AppText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
            <AppText variant="bodySmall" color={unread ? 'primary' : 'secondary'} style={{ flex: 1 }} numberOfLines={1}>
              {preview}
            </AppText>
            {unread ? (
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
                  {conversation.unreadCount}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    </Link>
  );
}
