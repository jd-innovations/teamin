import React, { useMemo } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, View } from 'react-native';

import { AppText, Button, Card, EventCard, Screen } from '@/components';
import { useEvents, type EventSummary } from '@/lib/events';
import { formatDayHeading, toDateKey } from '@/lib/format';
import { useGroups } from '@/lib/groups';
import { useTheme } from '@/theme';

export default function ScheduleScreen() {
  const theme = useTheme();
  const { events, isLoading, error, refresh } = useEvents();
  const { myGroups } = useGroups();

  const groupNames = useMemo(() => new Map(myGroups.map((g) => [g.id, g.name])), [myGroups]);

  const sections = useMemo(() => {
    const byDay = new Map<string, EventSummary[]>();
    for (const event of events) {
      // Only events for groups the user belongs to.
      if (!groupNames.has(event.groupId)) continue;
      const key = toDateKey(event.startsAt);
      byDay.set(key, [...(byDay.get(key) ?? []), event]);
    }
    return [...byDay.entries()].map(([key, data]) => ({ key, title: formatDayHeading(data[0]!.startsAt), data }));
  }, [events, groupNames]);

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => <EventCard event={item} groupName={groupNames.get(item.groupId) ?? 'Group'} />}
        renderSectionHeader={({ section }) => (
          <AppText variant="label" color="secondary" style={{ marginTop: theme.space[5], marginBottom: theme.space[3] }}>
            {section.title.toUpperCase()}
          </AppText>
        )}
        ItemSeparatorComponent={() => <View style={{ height: theme.space[3] }} />}
        contentContainerStyle={{ paddingHorizontal: theme.space[5], paddingBottom: theme.space[8], flexGrow: 1 }}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={isLoading ? <Loading /> : error ? <ErrorState message={error} onRetry={refresh} /> : <EmptyState />}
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

function EmptyState() {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[3], marginTop: theme.space[5] }}>
      <AppText variant="heading" align="center">
        Nothing scheduled
      </AppText>
      <AppText color="secondary" align="center">
        Upcoming events from your groups will show up here. Group admins can add events with the plus button.
      </AppText>
    </Card>
  );
}
