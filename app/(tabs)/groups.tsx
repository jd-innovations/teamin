import { Link } from 'expo-router';
import React from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { AppText, Button, Card, GroupCard, Screen } from '@/components';
import { useGroups } from '@/lib/groups';
import { useTheme } from '@/theme';

export default function GroupsScreen() {
  const theme = useTheme();
  const { myGroups, isLoading, error, refresh } = useGroups();

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <FlatList
        data={myGroups}
        keyExtractor={(g) => g.id}
        renderItem={({ item }) => <GroupCard group={item} />}
        ItemSeparatorComponent={() => <View style={{ height: theme.space[3] }} />}
        contentContainerStyle={{ padding: theme.space[5], flexGrow: 1 }}
        ListHeaderComponent={<JoinPrompt />}
        ListEmptyComponent={isLoading ? <Loading /> : error ? <ErrorState message={error} onRetry={refresh} /> : <EmptyState />}
        refreshControl={
          <RefreshControl refreshing={isLoading && myGroups.length > 0} onRefresh={refresh} tintColor={theme.color.icon.secondary} />
        }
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
    <Card style={{ alignItems: 'center', gap: theme.space[4] }}>
      <AppText variant="heading" align="center">
        Could not load groups
      </AppText>
      <AppText variant="bodySmall" color="secondary" align="center">
        {message}
      </AppText>
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </Card>
  );
}

function JoinPrompt() {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: theme.space[4],
        marginBottom: theme.space[5],
      }}
    >
      <AppText variant="bodySmall" color="secondary" style={{ flex: 1 }}>
        Have a code from a coach or organizer?
      </AppText>
      <Link href="/groups/join" asChild>
        <Button label="Join with code" variant="secondary" size="sm" />
      </Link>
    </View>
  );
}

function EmptyState() {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[4] }}>
      <AppText variant="heading" align="center">
        No groups yet
      </AppText>
      <AppText color="secondary" align="center">
        Create a group for your team, or join one with a code.
      </AppText>
      <Link href="/groups/create" asChild>
        <Button label="Create a group" />
      </Link>
    </Card>
  );
}
