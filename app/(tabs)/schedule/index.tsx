import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { AgendaEventCard, Button, Card, CategoryChips, DateStrip, AppText, Screen, WeatherAttribution } from '@/components';
import { useEvents } from '@/lib/events';
import { toDateKey } from '@/lib/format';
import { useGroups } from '@/lib/groups';
import { useTheme } from '@/theme';

const KIND_FILTERS = [
  { id: 'practice', name: 'Practices' },
  { id: 'game', name: 'Games' },
  { id: 'social', name: 'Social' },
];

export default function ScheduleScreen() {
  const theme = useTheme();
  const { events, isLoading, error, refresh } = useEvents();
  const { myGroups } = useGroups();

  const [date, setDate] = useState(() => toDateKey(new Date().toISOString()));
  const [kind, setKind] = useState<string | null>(null);

  const groupNames = useMemo(() => new Map(myGroups.map((g) => [g.id, g.name])), [myGroups]);

  const dayEvents = useMemo(
    () =>
      events.filter((e) => groupNames.has(e.groupId) && toDateKey(e.startsAt) === date && (kind === null || e.kind === kind)),
    [events, groupNames, date, kind],
  );

  // Dots on the week strip: days with events from my groups (matching the type filter).
  const markedDays = useMemo(
    () => new Set(events.filter((e) => groupNames.has(e.groupId) && (kind === null || e.kind === kind)).map((e) => toDateKey(e.startsAt))),
    [events, groupNames, kind],
  );

  const hasAnyUpcoming = useMemo(() => events.some((e) => groupNames.has(e.groupId)), [events, groupNames]);

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          // Inside the list so the whole screen scrolls as one (lets the large title collapse).
          <View style={{ marginHorizontal: -theme.space[5], paddingTop: theme.space[2], paddingBottom: theme.space[3], gap: theme.space[4] }}>
            <DateStrip value={date} onChange={setDate} marked={markedDays} />
            <CategoryChips categories={KIND_FILTERS} value={kind} onChange={setKind} />
          </View>
        }
        data={dayEvents}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => <AgendaEventCard event={item} groupName={groupNames.get(item.groupId) ?? 'Group'} />}
        ItemSeparatorComponent={() => <View style={{ height: theme.space[3] }} />}
        // Apple's attribution for the forecast badges on the cards, once per screen.
        ListFooterComponent={
          dayEvents.length > 0 ? (
            <View style={{ marginTop: theme.space[5] }}>
              <WeatherAttribution align="center" />
            </View>
          ) : null
        }
        contentContainerStyle={{ paddingHorizontal: theme.space[5], paddingBottom: theme.space[8], flexGrow: 1 }}
        ListEmptyComponent={
          isLoading ? (
            <Loading />
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : (
            <EmptyState hasAnyUpcoming={hasAnyUpcoming} filtered={kind !== null} />
          )
        }
        refreshControl={<RefreshControl refreshing={isLoading && events.length > 0} onRefresh={refresh} tintColor={theme.color.icon.secondary} />}
      />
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
    <Card style={{ alignItems: 'center', gap: theme.space[4], marginTop: theme.space[5] }}>
      <AppText variant="heading" align="center">
        Could not load the schedule
      </AppText>
      <AppText variant="bodySmall" color="secondary" align="center">
        {message}
      </AppText>
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </Card>
  );
}

function EmptyState({ hasAnyUpcoming, filtered }: { hasAnyUpcoming: boolean; filtered: boolean }) {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[3], marginTop: theme.space[5] }}>
      <AppText variant="heading" align="center">
        Nothing here
      </AppText>
      <AppText color="secondary" align="center">
        {filtered
          ? 'No events of this type on this day. Try another filter or day.'
          : hasAnyUpcoming
            ? 'No events on this day. Pick another day above.'
            : 'Upcoming events from your groups will show up here. Group admins can add events with the plus button.'}
      </AppText>
    </Card>
  );
}
