import { Link, Stack, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { AppText, Button, Card, EventCard, GroupCard, HomeActivityButton, HomeBanner, HomeMessagesButton, HomeWeatherCard, Screen, ShineText } from '@/components';
import { useEvents } from '@/lib/events';
import { useGroups } from '@/lib/groups';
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
  const { user } = useSession();
  const { myGroups, isLoading: groupsLoading } = useGroups();
  const { events, isLoading: eventsLoading } = useEvents();

  const groupNames = useMemo(() => new Map(myGroups.map((g) => [g.id, g.name])), [myGroups]);
  const nextEvent = useMemo(() => events.find((e) => groupNames.has(e.groupId)), [events, groupNames]);
  const firstName = user.displayName.split(' ')[0] || user.displayName;
  const previewGroups = myGroups.slice(0, TEAM_PREVIEW_COUNT);
  const salutation = greeting(new Date().getHours());
  // The glint plays every time Home comes back into focus, not just the first time.
  const [shineKey, setShineKey] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setShineKey((k) => k + 1);
    }, []),
  );

  return (
    <Screen background="secondary">
      {/* No navigation bar on Home: the greeting is the page's title and wraps instead of being cut
          off like a one-line iOS large title, with Activity and Messages beside it. */}
      <Stack.Screen options={{ title: 'Home', headerShown: false }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3], marginBottom: theme.space[6] }}>
        {/* Salutation small and gray, the name large, ending in the logo's orange "!" (the one brand accent), with a glint
            of that orange sweeping across it every time Home comes into view. */}
        <View accessible accessibilityRole="header" accessibilityLabel={`${salutation}, ${firstName}`} style={{ flex: 1 }}>
          <AppText color="secondary">{`${salutation},`}</AppText>
          <ShineText text={firstName} variant="display" suffix={{ text: '!', color: 'brand' }} playKey={shineKey} />
        </View>
        <HomeActivityButton />
        <HomeMessagesButton />
      </View>

      <HomeBanner />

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

function SectionHeader({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
      {children.toUpperCase()}
    </AppText>
  );
}
