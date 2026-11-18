import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, TextInput, View, useWindowDimensions } from 'react-native';

import { AppText, Button, Card, CategoryChips, ListingCard, Screen } from '@/components';
import { useListings } from '@/lib/listings';
import { useFontScale, useTheme } from '@/theme';

export default function MarketplaceScreen() {
  const theme = useTheme();
  const { scale } = useFontScale();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { categories, listings, filter, setFilter, isLoading, error, refresh, favoriteIds, toggleFavorite } = useListings();

  // Two columns from tablet width up; one on phones so titles wrap comfortably at Extra Large.
  const columns = width >= 600 ? 2 : 1;
  const body = theme.typography.body;
  // One horizontal inset shared by the search box, chips and cards so their edges line up.
  const inset = columns > 1 ? theme.space[3] : theme.space[5];

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        // Grid props only when there are two columns: on phones the list is built exactly like the
        // other tabs' lists, which keeps the iOS large title working.
        key={columns > 1 ? columns : undefined}
        ListHeaderComponent={
          // Inside the list so the whole screen scrolls as one (lets the large title collapse).
          <View style={{ marginHorizontal: -inset }}>
            <View style={{ paddingHorizontal: theme.space[5], paddingTop: theme.space[4], paddingBottom: theme.space[3] }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space[3],
                  paddingHorizontal: theme.space[4],
                  backgroundColor: theme.color.surface.card,
                  borderRadius: theme.radius.full,
                  borderWidth: theme.borderWidth.thin,
                  borderColor: theme.color.border.default,
                  minHeight: theme.layout.minTouchTarget,
                }}
              >
                <Ionicons name="search" size={theme.space[6]} color={theme.color.icon.secondary} />
                <TextInput
                  value={filter.query}
                  onChangeText={(query) => setFilter({ ...filter, query })}
                  placeholder="Search equipment"
                  placeholderTextColor={theme.color.text.tertiary}
                  accessibilityLabel="Search listings"
                  returnKeyType="search"
                  autoCorrect={false}
                  style={{
                    flex: 1,
                    color: theme.color.text.primary,
                    fontSize: body.fontSize * scale,
                    lineHeight: body.lineHeight * scale,
                    paddingVertical: theme.space[3],
                    ...(Platform.OS === 'web' ? { outlineWidth: 0 } : null),
                  }}
                />
              </View>
            </View>
            <View style={{ paddingBottom: theme.space[3] }}>
              <CategoryChips categories={categories} value={filter.categoryId} onChange={(categoryId) => setFilter({ ...filter, categoryId })} />
            </View>
            <View style={{ paddingHorizontal: theme.space[5], paddingBottom: theme.space[3] }}>
              <Button label="Sell an item" onPress={() => router.push('/listings/create')} />
            </View>
            <MyListingsRow />
          </View>
        }
        data={listings}
        numColumns={columns > 1 ? columns : undefined}
        keyExtractor={(l) => l.id}
        renderItem={({ item }) => (
          <View style={{ flex: 1 / columns, paddingVertical: theme.space[2], paddingHorizontal: columns > 1 ? theme.space[2] : 0 }}>
            <ListingCard listing={item} isFavorited={favoriteIds.has(item.id)} onToggleFavorite={() => void toggleFavorite(item.id)} />
          </View>
        )}
        contentContainerStyle={{ paddingHorizontal: inset, paddingBottom: theme.space[6], flexGrow: 1 }}
        ListEmptyComponent={isLoading ? <Loading /> : error ? <ErrorState message={error} onRetry={refresh} /> : <EmptyState hasFilter={Boolean(filter.query || filter.categoryId)} />}
        refreshControl={<RefreshControl refreshing={isLoading && listings.length > 0} onRefresh={refresh} tintColor={theme.color.icon.secondary} />}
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
    <Card style={{ alignItems: 'center', gap: theme.space[4], margin: theme.space[2] }}>
      <AppText variant="heading" align="center">
        Could not load listings
      </AppText>
      <AppText variant="bodySmall" color="secondary" align="center">
        {message}
      </AppText>
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </Card>
  );
}

function EmptyState({ hasFilter }: { hasFilter: boolean }) {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[3], margin: theme.space[2] }}>
      <AppText variant="heading" align="center">
        {hasFilter ? 'No matches' : 'Nothing listed yet'}
      </AppText>
      <AppText color="secondary" align="center">
        {hasFilter ? 'Try another search or category.' : 'Be the first: tap Sell an item to list your gear.'}
      </AppText>
    </Card>
  );
}

/** Entry to the seller's own listings (pending, sold, expired, renew). */
function MyListingsRow() {
  const theme = useTheme();
  const router = useRouter();
  return (
    <View style={{ paddingHorizontal: theme.space[5], paddingBottom: theme.space[3] }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/listings/mine')}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          paddingHorizontal: theme.space[4],
          minHeight: theme.layout.minTouchTarget,
          borderRadius: theme.radius.lg,
          backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
          borderWidth: theme.borderWidth.thin,
          borderColor: theme.color.border.subtle,
        })}
      >
        <Ionicons name="pricetags-outline" size={theme.space[6]} color={theme.color.icon.primary} />
        <AppText style={{ flex: 1 }}>My listings</AppText>
        <AppText variant="bodySmall" color="secondary">
          Renew, pending, sold
        </AppText>
        <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
      </Pressable>
    </View>
  );
}
