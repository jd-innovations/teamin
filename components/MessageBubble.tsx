import React from 'react';
import { Pressable, View } from 'react-native';

import type { Message, Reaction } from '@/lib/messages';
import { formatEventTime } from '@/lib/format';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { ChatPhoto } from './ChatPhoto';
import { LinkedText } from './LinkedText';
import { Location } from './Location';

export interface MessageBubbleProps {
  message: Message;
  reactions: Reaction[];
  isMine: boolean;
  /** Hide the avatar/name when the previous message is from the same sender. */
  continued: boolean;
  currentUserId: string;
  onToggleReaction: (emoji: string) => void;
  /** Tap on a photo: open it full screen. */
  onOpenPhoto?: (uri: string, path?: string) => void;
}

/**
 * One chat message. Own messages align right on the inverse surface; others
 * align left on the card surface. Reactions render as chips under the bubble.
 * Layout uses no fixed heights so Extra Large text wraps freely.
 */
export function MessageBubble({ message, reactions, isMine, continued, currentUserId, onToggleReaction, onOpenPhoto }: MessageBubbleProps) {
  const theme = useTheme();
  const deleted = message.deletedAt !== null;

  const grouped = new Map<string, { count: number; mine: boolean }>();
  for (const r of reactions) {
    const entry = grouped.get(r.emoji) ?? { count: 0, mine: false };
    entry.count += 1;
    if (r.userId === currentUserId) entry.mine = true;
    grouped.set(r.emoji, entry);
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: isMine ? 'flex-end' : 'flex-start',
        alignItems: 'flex-end',
        gap: theme.space[3],
        marginTop: continued ? theme.space[1] : theme.space[4],
      }}
    >
      {!isMine ? (
        <View style={{ width: theme.space[8] }}>{!continued ? <Avatar name={message.senderName} uri={message.senderAvatarUrl} size="sm" /> : null}</View>
      ) : null}
      <View style={{ maxWidth: '80%', alignItems: isMine ? 'flex-end' : 'flex-start' }}>
        {!isMine && !continued ? (
          <AppText variant="caption" color="tertiary" style={{ marginBottom: theme.space[1], marginLeft: theme.space[3] }}>
            {message.senderName}
          </AppText>
        ) : null}
        {!deleted && message.kind === 'image' ? (
          <ChatPhoto
            path={(message.meta as { path?: string } | undefined)?.path}
            localUri={(message.meta as { localUri?: string } | undefined)?.localUri}
            width={(message.meta as { width?: number } | undefined)?.width}
            height={(message.meta as { height?: number } | undefined)?.height}
            onPress={onOpenPhoto}
          />
        ) : !deleted && message.kind === 'spot' ? (
          <View style={{ width: theme.space[11] * 4, maxWidth: '100%', gap: theme.space[1] }}>
            <AppText variant="caption" color="tertiary">
              Suggested meet-up spot
            </AppText>
            <Location
              name={String((message.meta as { name?: string } | undefined)?.name ?? '')}
              address=""
              latitude={Number((message.meta as { latitude?: number } | undefined)?.latitude ?? 0)}
              longitude={Number((message.meta as { longitude?: number } | undefined)?.longitude ?? 0)}
            />
          </View>
        ) : (
          <View
            accessibilityLabel={`${message.senderName}, ${formatEventTime(message.createdAt)}: ${deleted ? 'message deleted' : message.body}`}
            style={{
              backgroundColor: isMine ? theme.color.surface.inverse : theme.color.surface.card,
              borderWidth: isMine ? 0 : theme.borderWidth.thin,
              borderColor: theme.color.border.subtle,
              borderRadius: theme.radius.lg,
              borderBottomRightRadius: isMine ? theme.radius.sm : theme.radius.lg,
              borderBottomLeftRadius: isMine ? theme.radius.lg : theme.radius.sm,
              paddingHorizontal: theme.space[4],
              paddingVertical: theme.space[3],
            }}
          >
            {deleted ? (
              <AppText color={isMine ? 'inverse' : 'tertiary'} style={{ fontStyle: 'italic' }}>
                Message deleted
              </AppText>
            ) : (
              <LinkedText color={isMine ? 'inverse' : 'primary'}>{message.body}</LinkedText>
            )}
          </View>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2], marginTop: theme.space[1], alignItems: 'center' }}>
          {[...grouped.entries()].map(([emoji, { count, mine }]) => (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={`${emoji} ${count}${mine ? ', you reacted' : ''}`}
              onPress={() => onToggleReaction(emoji)}
              style={{
                flexDirection: 'row',
                gap: theme.space[1],
                paddingHorizontal: theme.space[3],
                paddingVertical: theme.space[1],
                borderRadius: theme.radius.full,
                borderWidth: theme.borderWidth.thin,
                borderColor: mine ? theme.color.border.focus : theme.color.border.default,
                backgroundColor: theme.color.surface.card,
              }}
            >
              <AppText variant="caption">{emoji}</AppText>
              <AppText variant="caption" color="secondary">
                {count}
              </AppText>
            </Pressable>
          ))}
          <AppText variant="caption" color="tertiary">
            {formatEventTime(message.createdAt)}
          </AppText>
        </View>
      </View>
    </View>
  );
}
