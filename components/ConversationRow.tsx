import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Platform, Pressable, View } from 'react-native';

import type { Conversation } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Avatar } from './Avatar';

export interface ConversationRowProps {
  conversation: Conversation;
  showDivider: boolean;
  /** Long-press (or right-click on web): mute / archive options. */
  onLongPress?: () => void;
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

/**
 * Inbox row: avatar, title, time, and the latest message ("You: …" for your
 * own, "Sam: …" in groups). Unread chats are bold with a dot; muted chats show
 * a muted bell. Navigates with router.push (a Link-wrapped Pressable does not
 * reliably forward function-form styles).
 */
export function ConversationRow({ conversation: c, showDivider, onLongPress }: ConversationRowProps) {
  const theme = useTheme();
  const router = useRouter();
  const { user } = useSession();
  const unread = c.unreadCount > 0 && !c.muted;

  const mine = c.lastMessageSenderId ? c.lastMessageSenderId === user.id : false;
  const who = mine ? 'You' : c.type === 'group' && c.lastMessageSender ? c.lastMessageSender.split(' ')[0] : '';
  const preview = c.lastMessageBody ? `${who ? `${who}: ` : ''}${c.lastMessageBody}` : 'No messages yet';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${c.title}${c.muted ? ', muted' : ''}${c.unreadCount > 0 ? `, ${c.unreadCount} unread` : ''}. ${preview}`}
      accessibilityHint={onLongPress ? 'Long press for mute and archive' : undefined}
      onPress={() => router.push({ pathname: '/conversations/[id]', params: { id: c.id } })}
      onLongPress={onLongPress}
      delayLongPress={350}
      {...(onLongPress && Platform.OS === 'web'
        ? {
            onContextMenu: (e: { preventDefault: () => void }) => {
              e.preventDefault();
              onLongPress();
            },
          }
        : null)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        paddingHorizontal: theme.space[5],
        paddingVertical: theme.space[4],
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
        borderBottomWidth: showDivider ? theme.borderWidth.thin : 0,
        borderBottomColor: theme.color.border.subtle,
      })}
    >
      <Avatar name={c.title} size="md" />
      <View style={{ flex: 1, gap: theme.space[1], minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[2] }}>
          <AppText variant={unread ? 'bodyStrong' : 'body'} style={{ flex: 1 }} numberOfLines={1}>
            {c.title}
          </AppText>
          {c.muted ? <Ionicons name="notifications-off-outline" size={theme.space[4]} color={theme.color.icon.secondary} /> : null}
          <AppText variant="caption" color="tertiary">
            {relativeTime(c.lastMessageAt)}
          </AppText>
        </View>
        {c.listing ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
            <AppText variant="caption" color="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
              {c.buyerId === user.id ? 'Buying' : 'Selling'} · {c.listing.title}
            </AppText>
            {c.listing.status !== 'active' ? (
              <View style={{ paddingHorizontal: theme.space[2], borderRadius: theme.radius.sm, backgroundColor: theme.color.surface.inverse }}>
                <AppText variant="caption" color="inverse">
                  {c.listing.status === 'sold' ? 'SOLD' : 'REMOVED'}
                </AppText>
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <AppText variant={unread ? 'bodyStrong' : 'bodySmall'} color={unread ? 'primary' : 'secondary'} style={{ flex: 1 }} numberOfLines={1}>
            {preview}
          </AppText>
          {unread ? (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no"
              style={{ width: theme.space[3], height: theme.space[3], borderRadius: theme.radius.full, backgroundColor: theme.color.text.primary }}
            />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
