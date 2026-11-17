import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { AppText, Button, Card, CategoryChips, ConversationRow, Screen, Sheet, SwipeRow } from '@/components';
import { useMessages, type Conversation } from '@/lib/messages';
import { useTheme } from '@/theme';

type Filter = 'group' | 'direct' | 'listing' | 'archived';

/**
 * Inbox. Filter chips (All / Groups / Direct / Archived). Swipe a row left for
 * Mute and Archive, or long-press it (right-click on web) for the same.
 * Archived chats come back on their own when a new message arrives.
 */
export default function MessagesScreen() {
  const theme = useTheme();
  const { conversations, isLoading, error, refreshConversations, setConversationState } = useMessages();
  const [filter, setFilter] = useState<Filter | null>(null);
  const [menuFor, setMenuFor] = useState<Conversation | null>(null);

  const archivedCount = conversations.filter((c) => c.archivedAt).length;
  const chips = useMemo(
    () => [
      { id: 'group', name: 'Groups' },
      { id: 'direct', name: 'Direct' },
      { id: 'listing', name: 'Marketplace' },
      ...(archivedCount > 0 ? [{ id: 'archived', name: `Archived · ${archivedCount}` }] : []),
    ],
    [archivedCount],
  );
  const visible = conversations.filter((c) =>
    filter === 'archived'
      ? !!c.archivedAt
      : !c.archivedAt &&
        (filter === null ||
          (filter === 'listing' ? !!c.listing : filter === 'direct' ? c.type === 'direct' && !c.listing : c.type === filter)),
  );

  const toggleMute = (c: Conversation) => void setConversationState(c.id, { muted: !c.muted });
  const toggleArchive = (c: Conversation) => void setConversationState(c.id, { archived: !c.archivedAt });

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={visible}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={
          <View style={{ paddingVertical: theme.space[3] }}>
            <CategoryChips categories={chips} value={filter} onChange={(v) => setFilter(v as Filter | null)} />
          </View>
        }
        renderItem={({ item, index }) => (
          <View
            style={{
              marginHorizontal: theme.space[5],
              borderLeftWidth: theme.borderWidth.thin,
              borderRightWidth: theme.borderWidth.thin,
              borderColor: theme.color.border.subtle,
              ...(index === 0
                ? { borderTopWidth: theme.borderWidth.thin, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, overflow: 'hidden' as const }
                : null),
              ...(index === visible.length - 1
                ? { borderBottomWidth: theme.borderWidth.thin, borderBottomLeftRadius: theme.radius.lg, borderBottomRightRadius: theme.radius.lg, overflow: 'hidden' as const }
                : null),
            }}
          >
            <SwipeRow
              actions={[
                { label: item.muted ? 'Unmute' : 'Mute', onPress: () => toggleMute(item) },
                { label: item.archivedAt ? 'Unarchive' : 'Archive', onPress: () => toggleArchive(item), tone: 'primary' },
              ]}
            >
              <ConversationRow conversation={item} showDivider={index < visible.length - 1} onLongPress={() => setMenuFor(item)} />
            </SwipeRow>
          </View>
        )}
        contentContainerStyle={{ paddingBottom: theme.space[8], flexGrow: 1 }}
        ListEmptyComponent={
          isLoading ? (
            <Loading />
          ) : error ? (
            <ErrorState message={error} onRetry={refreshConversations} />
          ) : (
            <EmptyState filter={filter} />
          )
        }
        refreshControl={<RefreshControl refreshing={isLoading && conversations.length > 0} onRefresh={refreshConversations} tintColor={theme.color.icon.secondary} />}
      />

      <Sheet visible={menuFor !== null} onClose={() => setMenuFor(null)}>
        <AppText variant="heading">{menuFor?.title}</AppText>
        <Button
          label={menuFor?.muted ? 'Unmute notifications' : 'Mute notifications'}
          variant="secondary"
          onPress={() => {
            if (menuFor) toggleMute(menuFor);
            setMenuFor(null);
          }}
        />
        <Button
          label={menuFor?.archivedAt ? 'Move to inbox' : 'Archive'}
          variant="secondary"
          onPress={() => {
            if (menuFor) toggleArchive(menuFor);
            setMenuFor(null);
          }}
        />
        <Button label="Cancel" variant="ghost" onPress={() => setMenuFor(null)} />
      </Sheet>
    </Screen>
  );
}

function Loading() {
  const theme = useTheme();
  return (
    <View style={{ paddingVertical: theme.space[9], alignItems: 'center' }}>
      <ActivityIndicator color={theme.color.icon.secondary} />
    </View>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[4], marginHorizontal: theme.space[5] }}>
      <AppText variant="heading" align="center">
        Could not load messages
      </AppText>
      <AppText variant="bodySmall" color="secondary" align="center">
        {message}
      </AppText>
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </Card>
  );
}

function EmptyState({ filter }: { filter: Filter | null }) {
  const theme = useTheme();
  const [title, body] =
    filter === 'archived'
      ? ['Nothing archived', 'Archived chats come back when there is a new message.']
      : filter === 'group'
        ? ['No group chats', 'Every group you join has a chat.']
        : filter === 'direct'
          ? ['No direct messages', 'Tap a member on a roster to message them directly.']
          : filter === 'listing'
            ? ['No marketplace chats', 'Message a seller from any listing. Chats about your listings show up here too.']
          : ['No conversations', 'Every group you join has a chat. Tap a member on a roster to message them directly.'];
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[3], marginHorizontal: theme.space[5] }}>
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      <AppText color="secondary" align="center">
        {body}
      </AppText>
    </Card>
  );
}
