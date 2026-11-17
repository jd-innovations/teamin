import React from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { AppText, Button, Card, ConversationRow, Screen } from '@/components';
import { useMessages } from '@/lib/messages';
import { useTheme } from '@/theme';

export default function MessagesScreen() {
  const theme = useTheme();
  const { conversations, isLoading, error, refreshConversations } = useMessages();

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <FlatList
        data={conversations}
        keyExtractor={(c) => c.id}
        renderItem={({ item, index }) => <ConversationRow conversation={item} showDivider={index < conversations.length - 1} />}
        style={{ flex: 1 }}
        contentContainerStyle={
          conversations.length > 0
            ? {
                margin: theme.space[5],
                backgroundColor: theme.color.surface.card,
                borderRadius: theme.radius.lg,
                borderWidth: theme.borderWidth.thin,
                borderColor: theme.color.border.subtle,
                overflow: 'hidden',
              }
            : { padding: theme.space[5], flexGrow: 1 }
        }
        ListEmptyComponent={isLoading ? <Loading /> : error ? <ErrorState message={error} onRetry={refreshConversations} /> : <EmptyState />}
        refreshControl={<RefreshControl refreshing={isLoading && conversations.length > 0} onRefresh={refreshConversations} tintColor={theme.color.icon.secondary} />}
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
        Could not load messages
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
    <Card style={{ alignItems: 'center', gap: theme.space[3] }}>
      <AppText variant="heading" align="center">
        No conversations
      </AppText>
      <AppText color="secondary" align="center">
        Every group you join has a chat. Tap a member on a roster to message them directly.
      </AppText>
    </Card>
  );
}
