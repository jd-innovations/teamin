import { Ionicons } from '@expo/vector-icons';
import { Link, Stack, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { AppText, Button, Card, GroupCard, HomeBanner, HomeHeaderActions, HomeQuickActions, HomeWeatherCard, NextUpCard, Screen, ShineText, TeamSetupCard } from '@/components';
import { useEvents } from '@/lib/events';
import { useGroups } from '@/lib/groups';
import { useSession } from '@/lib/session';
import { needsSetup, setupSteps, useSetupFlags } from '@/lib/teamSetup';
import { canManage } from '@/lib/teamTools';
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
  const router = useRouter();
  // Only admins and co-managers can create events; members get a way to the schedule instead.
  const managesAny = myGroups.some((g) => canManage(g.myRole));
  // New teams you organize that still need people or an event (newest first); the card shows the first one.
  const managedIds = myGroups.filter((g) => canManage(g.myRole)).map((g) => g.id);
  const setupFlags = useSetupFlags(managedIds);
  const setup = useMemo(() => {
    if (!setupFlags.ready) return undefined;
    const withEvents = new Set(events.map((e) => e.groupId));
    return myGroups
      .map((g) => {
        const input = {
          createdAt: g.createdAt,
          memberCount: g.memberCount,
          hasEvent: withEvents.has(g.id),
          canManage: canManage(g.myRole),
          inviteShared: setupFlags.invited.has(g.id),
        };
        return { group: g, input, steps: setupSteps(input) };
      })
      .filter((c) => needsSetup(c.input) && !setupFlags.hidden.has(c.group.id))
      .sort((a, b) => b.group.createdAt.localeCompare(a.group.createdAt))[0];
  }, [myGroups, events, setupFlags]);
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
          off like a one-line iOS large title. Activity and Messages sit beside the salutation, so the name below gets
          the full width (long names stay on one line longer). */}
      <Stack.Screen options={{ title: 'Home', headerShown: false }} />
      <View style={{ marginBottom: theme.space[6] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          {/* Read once, with the name, by the header below. */}
          <AppText color="secondary" style={{ flex: 1 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
            {`${salutation},`}
          </AppText>
          <HomeHeaderActions />
        </View>
        {/* The name large, ending in the logo's orange "!" (the one brand accent), with a glint of that orange sweeping
            across it every time Home comes into view. */}
        <View accessible accessibilityRole="header" accessibilityLabel={`${salutation}, ${firstName}`}>
          <ShineText text={firstName} variant="display" suffix={{ text: '!', color: 'brand' }} playKey={shineKey} />
        </View>
      </View>

      <HomeBanner />

      <View style={{ marginBottom: theme.space[7] }}>
        <HomeWeatherCard />
      </View>

      {setup ? (
        <View style={{ marginBottom: theme.space[7] }}>
          <SectionHeader>Finish setting up</SectionHeader>
          <TeamSetupCard
            variant="compact"
            teamName={setup.group.name}
            steps={setup.steps}
            onStep={(key) =>
              key === 'event'
                ? router.push({ pathname: '/events/create', params: { groupId: setup.group.id } })
                : router.push({ pathname: '/groups/[id]', params: { id: setup.group.id, open: 'invite' } })
            }
            onSeeAll={() => router.push({ pathname: '/groups/[id]', params: { id: setup.group.id } })}
          />
        </View>
      ) : null}

      <SectionHeader>Next up</SectionHeader>
      {eventsLoading && events.length === 0 ? (
        <Loading />
      ) : nextEvent ? (
        <NextUpCard event={nextEvent} groupName={groupNames.get(nextEvent.groupId) ?? 'Group'} />
      ) : (
        <Card style={{ gap: theme.space[5] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
            <View
              style={{
                width: theme.space[10],
                height: theme.space[10],
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.background.secondary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="calendar-outline" size={theme.space[7]} color={theme.color.icon.secondary} />
            </View>
            <View style={{ flex: 1, gap: theme.space[1] }}>
              <AppText variant="bodyStrong">{myGroups.length === 0 ? 'Nothing scheduled yet' : 'You’re all caught up'}</AppText>
              <AppText variant="bodySmall" color="secondary">
                {/* With no team yet, point at the card below rather than leaving two dead ends. */}
                {!groupsLoading && myGroups.length === 0 ? 'Join a team to see its practices and games here.' : 'No upcoming events on your schedule.'}
              </AppText>
            </View>
          </View>
          {managesAny ? (
            <Button label="New event" icon="add" size="sm" onPress={() => router.push('/events/create')} />
          ) : myGroups.length > 0 ? (
            <Button label="See schedule" size="sm" variant="secondary" onPress={() => router.push('/schedule')} />
          ) : null}
        </Card>
      )}

      {myGroups.length > 0 ? (
        <View style={{ marginTop: theme.space[8] }}>
          <SectionHeader>Quick actions</SectionHeader>
          <HomeQuickActions groups={myGroups} />
        </View>
      ) : null}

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
        // Most people arrive invited by a coach or organizer, so joining comes first; starting a group is second.
        <Card style={{ gap: theme.space[4] }}>
          <View style={{ gap: theme.space[1] }}>
            <AppText variant="bodyStrong">Get on a team</AppText>
            <AppText color="secondary">Got a code or link from your coach or organizer? Join with it, or start a group of your own.</AppText>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
            <Link href="/groups/join" asChild>
              <Button label="Join with a code" size="sm" />
            </Link>
            <Link href="/groups/create" asChild>
              <Button label="Create a group" size="sm" variant="secondary" />
            </Link>
          </View>
          <Link href="/directory" asChild>
            <Pressable accessibilityRole="link" hitSlop={theme.space[2]} style={{ minHeight: theme.layout.minTouchTarget, justifyContent: 'center', alignSelf: 'flex-start' }}>
              <AppText variant="label">Find players and coaches</AppText>
            </Pressable>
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
