import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import React from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, TextInput, View, type ViewStyle, useWindowDimensions } from 'react-native';

import { AppText, Button, Card, CategoryChips, ListingCard, Screen } from '@/components';
import { useListings } from '@/lib/listings';
import { useFontScale, useTheme } from '@/theme';

export default function MarketplaceScreen() {
  const theme = useTheme();
  const { scale } = useFontScale();
  const { width } = useWindowDimensions();
  const { categories, listings, filter, setFilter, isLoading, error, refresh, favoriteIds, toggleFavorite } = useListings();

  // Two columns from tablet width up; one on phones so titles wrap comfortably at Extra Large.
  const columns = width >= 600 ? 2 : 1;
  const body = theme.typography.body;

  return (
    <Screen background="secondary" scroll={false} padded={false}>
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

      <FlatList
        key={columns}
        data={listings}
        numColumns={columns}
        keyExtractor={(l) => l.id}
        renderItem={({ item }) => (
          <View style={{ flex: 1 / columns, padding: theme.space[2] }}>
            <ListingCard listing={item} isFavorited={favoriteIds.has(item.id)} onToggleFavorite={() => void toggleFavorite(item.id)} />
          </View>
        )}
        contentContainerStyle={{ paddingHorizontal: theme.space[3], paddingBottom: theme.space[10] + theme.space[6], flexGrow: 1 }}
        ListEmptyComponent={isLoading ? <Loading /> : error ? <ErrorState message={error} onRetry={refresh} /> : <EmptyState hasFilter={Boolean(filter.query || filter.categoryId)} />}
        refreshControl={<RefreshControl refreshing={isLoading && listings.length > 0} onRefresh={refresh} tintColor={theme.color.icon.secondary} />}
      />
      <SellFab />
    </Screen>
  );
}

/** Floating action button so "sell something" stays reachable while scrolling the grid. */
function SellFab() {
  const theme = useTheme();
  return (
    // The positioning lives on this plain View, not on the Pressable a Link wraps via
    // asChild — Link's prop cloning does not reliably carry a function-form `style`
    // (including position) through onto the rendered element.
    //
    // On web, Screen's non-scrolling mode does not clip content to the viewport (the
    // whole page grows and the browser scrolls, rather than the list scrolling inside a
    // fixed-height box), so "absolute" would anchor to the full scrollable content
    // height, not the visible screen — hence "fixed" on web specifically.
    <View
      style={{
        position: Platform.OS === 'web' ? ('fixed' as ViewStyle['position']) : 'absolute',
        right: theme.space[5],
        bottom: theme.space[5],
      }}
    >
      <Link href="/listings/create" asChild>
        {/* children-as-function, not a style function: a Link-wrapped Pressable does not
            reliably forward a function-form `style` prop (confirmed — width and position
            both silently failed to apply that way), but the children render-prop is the
            pattern already proven reliable everywhere else (GroupCard, EventCard, ...). */}
        <Pressable accessibilityRole="button" accessibilityLabel="Sell an item">
          {({ pressed }) => (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[2],
                paddingHorizontal: theme.space[6],
                minHeight: theme.layout.minTouchTarget + theme.space[2],
                borderRadius: theme.radius.full,
                backgroundColor: pressed ? theme.color.action.primary.backgroundPressed : theme.color.action.primary.background,
                // Separation from the grid comes from a border, not a shadow — there is no
                // elevation/shadow scale in the token system yet, and this is the only floating
                // element in the app so far, not worth inventing raw shadow numbers for.
                borderWidth: theme.borderWidth.thick,
                borderColor: theme.color.background.primary,
              }}
            >
              <Ionicons name="add" size={theme.space[6]} color={theme.color.icon.inverse} />
              <AppText variant="bodyStrong" color="inverse">
                Sell
              </AppText>
            </View>
          )}
        </Pressable>
      </Link>
    </View>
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
        {hasFilter ? 'Try another search or category.' : 'Be the first to list gear with the plus button.'}
      </AppText>
    </Card>
  );
}
