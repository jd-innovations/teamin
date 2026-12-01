import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import { AppText, Button, Screen } from '@/components';
import { useActivity, type ActivityItem, type ActivityKind } from '@/lib/activity';
import { isInAppLink } from '@/lib/adminMessages';
import { relativeTime } from '@/lib/format';
import { useTheme } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const KIND_ICON: Record<ActivityKind, IconName> = {
  team: 'people-outline',
  marketplace: 'storefront-outline',
  account: 'shield-checkmark-outline',
  news: 'megaphone-outline',
};

const KIND_LABEL: Record<ActivityKind, string> = {
  team: 'Team update',
  marketplace: 'Marketplace',
  account: 'Account notice',
  news: 'From TeamIn',
};

/**
 * Activity (docs/activity-design.md): every notice TeamIn sent you except chat messages, newest first, kept 90 days.
 * Opening the screen marks what it shows as read; rows that were new keep their highlight until you leave.
 */
export default function ActivityScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { list, markRead } = useActivity();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const loadingMore = useRef(false);

  const load = useCallback(async () => {
    try {
      const page = await list(null);
      setItems(page);
      setHasMore(page.length > 0);
      setError(null);
      if (page.some((i) => !i.readAt)) await markRead(page[0].createdAt);
    } catch {
      setError("Couldn't load your activity. Pull down to try again.");
      setItems((prev) => prev ?? []);
    }
  }, [list, markRead]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function loadMore() {
    if (!items || items.length === 0 || !hasMore || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await list(items[items.length - 1].createdAt);
      setItems((prev) => [...(prev ?? []), ...page.filter((p) => !(prev ?? []).some((i) => i.id === p.id))]);
      setHasMore(page.length > 0);
    } catch {
      // The next scroll to the end tries again.
    } finally {
      loadingMore.current = false;
    }
  }

  function open(item: ActivityItem) {
    if (item.url && isInAppLink(item.url)) router.push(item.url as Href);
  }

  if (items === null) {
    return (
      <Screen background="secondary">
        <ActivityIndicator color={theme.color.icon.secondary} style={{ marginTop: theme.space[8] }} />
      </Screen>
    );
  }

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={items}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingVertical: theme.space[4], paddingHorizontal: theme.space[5], gap: theme.space[2] }}
        ListHeaderComponent={
          error ? (
            <AppText color="secondary" style={{ marginBottom: theme.space[3] }}>
              {error}
            </AppText>
          ) : null
        }
        ListEmptyComponent={
          error ? null : (
            <View style={{ alignItems: 'center', gap: theme.space[3], paddingVertical: theme.space[8], paddingHorizontal: theme.space[5] }}>
              <Ionicons name="notifications-outline" size={theme.space[8]} color={theme.color.icon.secondary} />
              <AppText variant="title">No activity yet</AppText>
              <AppText color="secondary" style={{ textAlign: 'center' }}>
                Event changes, announcements, marketplace reminders and account notices show up here. Chats are in Messages.
              </AppText>
            </View>
          )
        }
        renderItem={({ item }) => <ActivityRow item={item} onPress={() => open(item)} />}
        ListFooterComponent={
          <View style={{ alignItems: 'center', gap: theme.space[3], paddingTop: theme.space[5] }}>
            {items.length > 0 ? (
              <AppText variant="caption" color="secondary" style={{ textAlign: 'center' }}>
                Activity is kept for 90 days.
              </AppText>
            ) : null}
            <Button label="Notification settings" variant="ghost" onPress={() => router.push('/settings/notifications')} />
          </View>
        }
      />
    </Screen>
  );
}

function ActivityRow({ item, onPress }: { item: ActivityItem; onPress: () => void }) {
  const theme = useTheme();
  const isNew = !item.readAt;
  const tappable = !!item.url && isInAppLink(item.url);

  return (
    <Pressable
      onPress={onPress}
      disabled={!tappable}
      accessibilityRole={tappable ? 'button' : undefined}
      accessibilityLabel={`${isNew ? 'New. ' : ''}${KIND_LABEL[item.kind]}. ${item.title}. ${item.body}. ${relativeTime(item.createdAt)}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: theme.space[4],
        padding: theme.space[4],
        borderRadius: theme.radius.lg,
        borderWidth: theme.borderWidth.thin,
        borderColor: isNew ? theme.color.border.strong : theme.color.border.subtle,
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
      })}
    >
      <View
        style={{
          width: theme.space[8],
          height: theme.space[8],
          borderRadius: theme.radius.full,
          backgroundColor: theme.color.background.secondary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={KIND_ICON[item.kind]} size={theme.space[5]} color={theme.color.icon.primary} />
      </View>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          <AppText variant={isNew ? 'bodyStrong' : 'body'} numberOfLines={2} style={{ flex: 1 }}>
            {item.title}
          </AppText>
          <AppText variant="caption" color="secondary">
            {relativeTime(item.createdAt)}
          </AppText>
          {isNew ? (
            <View style={{ width: theme.space[2], height: theme.space[2], borderRadius: theme.radius.full, backgroundColor: theme.color.text.primary }} />
          ) : null}
        </View>
        {item.body ? (
          <AppText color="secondary" numberOfLines={3}>
            {item.body}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}
