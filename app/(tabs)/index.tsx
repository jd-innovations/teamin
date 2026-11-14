import { Ionicons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { AppText, Button, Card, EventCard, GroupCard, HomeWeatherCard, Screen } from '@/components';
import { useEvents } from '@/lib/events';
import { useGroups } from '@/lib/groups';
import { useMessages } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

function greeting(hour: number): string {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const TEAM_PREVIEW_COUNT = 4;

/**
 * Dashboard: a quick "what's next" and "your teams" summary. Everything here
 * is read from the same providers the tabs already use, so it stays in sync
 * without a separate fetch, and every card is a component already used
 * elsewhere (EventCard, GroupCard) so the surface matches the rest of the app.
 */
export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { user } = useSession();
  const { myGroups, isLoading: groupsLoading } = useGroups();
  const { events, isLoading: eventsLoading } = useEvents();
  const { conversations } = useMessages();

  const groupNames = useMemo(() => new Map(myGroups.map((g) => [g.id, g.name])), [myGroups]);
  const nextEvent = useMemo(() => events.find((e) => groupNames.has(e.groupId)), [events, groupNames]);
  const firstName = user.displayName.split(' ')[0] || user.displayName;
  const previewGroups = myGroups.slice(0, TEAM_PREVIEW_COUNT);
  const unreadMessages = useMemo(() => conversations.reduce((sum, c) => sum + c.unreadCount, 0), [conversations]);

  return (
    <Screen background="secondary">
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: theme.space[6] }}>
        <View>
          <AppText variant="bodySmall" color="secondary">
            {greeting(new Date().getHours())}
          </AppText>
          <AppText variant="display">{firstName} 👋</AppText>
        </View>
        <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
          <HeaderIconButton icon="chatbubble-outline" badge={unreadMessages} accessibilityLabel="Messages" onPress={() => router.push('/messages')} />
          <HeaderIconButton icon="notifications-outline" accessibilityLabel="Notifications" />
        </View>
      </View>

      <View style={{ marginBottom: theme.space[7] }}>
        <HomeWeatherCard />
      </View>

      <SectionHeader>Next up</SectionHeader>
      {eventsLoading && events.length === 0 ? (
        <Loading />
      ) : nextEvent ? (
        <EventCard event={nextEvent} groupName={groupNames.get(nextEvent.groupId) ?? 'Group'} />
      ) : (
        <Card>
          <AppText color="secondary">Nothing on your schedule yet.</AppText>
        </Card>
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: theme.space[8], marginBottom: theme.space[3] }}>
        <AppText variant="label" color="secondary">
          YOUR TEAMS
        </AppText>
        <Link href="/groups" asChild>
          <Pressable accessibilityRole="link" hitSlop={theme.space[3]} style={{ minHeight: theme.layout.minTouchTarget, justifyContent: 'center' }}>
            <AppText variant="label">See all</AppText>
          </Pressable>
        </Link>
      </View>

      {groupsLoading && myGroups.length === 0 ? (
        <Loading />
      ) : previewGroups.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: theme.space[4] }}>
          <AppText color="secondary" align="center">
            You have not joined a team yet.
          </AppText>
          <Link href="/groups/create" asChild>
            <Button label="Create a group" size="sm" />
          </Link>
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {previewGroups.map((group) => (
            <GroupCard key={group.id} group={group} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function Loading() {
  const theme = useTheme();
  return (
    <View style={{ paddingVertical: theme.space[7], alignItems: 'center' }}>
      <ActivityIndicator color={theme.color.icon.secondary} />
    </View>
  );
}

/**
 * Circular icon button for the home header row. `onPress` is optional so the
 * notifications bell can render as a placeholder (no notifications-center
 * feature exists yet) without looking disabled.
 */
function HeaderIconButton({
  icon,
  badge,
  accessibilityLabel,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  badge?: number;
  accessibilityLabel: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const showBadge = !!badge && badge > 0;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={showBadge ? `${accessibilityLabel}, ${badge} unread` : accessibilityLabel}
      style={({ pressed }) => ({
        width: theme.layout.minTouchTarget,
        height: theme.layout.minTouchTarget,
        borderRadius: theme.radius.full,
        backgroundColor: theme.color.surface.elevated,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed && onPress ? theme.opacity.pressed : 1,
      })}
    >
      <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.primary} />
      {showBadge ? (
        <View
          style={{
            position: 'absolute',
            top: -theme.space[1],
            right: -theme.space[1],
            minWidth: theme.space[5],
            height: theme.space[5],
            paddingHorizontal: theme.space[1],
            borderRadius: theme.radius.full,
            backgroundColor: theme.color.surface.inverse,
            borderWidth: theme.borderWidth.thin,
            borderColor: theme.color.background.secondary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText variant="caption" color="inverse">
            {badge}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

function SectionHeader({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
      {children.toUpperCase()}
    </AppText>
  );
}
