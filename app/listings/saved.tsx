import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components';
import { sizedImageUrl } from '@/lib/imageSize';
import { lessonSummary } from '@/lib/lessons';
import { listingPriceText, statusLabel, useListings, type Listing } from '@/lib/listings';
import { useTheme } from '@/theme';

/**
 * Listings you hearted, most recently saved first. Only what's still active or pending shows: sold, expired and
 * removed listings (and blocked sellers) drop out by themselves. Un-hearting removes the row at once.
 */
export default function SavedListingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { loadFavorites, favoriteIds, toggleFavorite } = useListings();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await loadFavorites());
    } catch {
      setError('Could not load your saved listings.');
    }
  }, [loadFavorites]);

  // Reload when coming back from a listing, which may have been saved, un-saved or sold meanwhile.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const visible = (items ?? []).filter((l) => favoriteIds.has(l.id));

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <Stack.Screen options={{ title: 'Saved' }} />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={visible}
        keyExtractor={(l) => l.id}
        renderItem={({ item }) => (
          <Row listing={item} onOpen={() => router.push({ pathname: '/listings/[id]', params: { id: item.id } })} onUnsave={() => void toggleFavorite(item.id)} />
        )}
        ItemSeparatorComponent={() => <View style={{ height: theme.space[3] }} />}
        contentContainerStyle={{ paddingHorizontal: theme.space[5], paddingTop: theme.space[4], paddingBottom: theme.space[6], flexGrow: 1 }}
        ListEmptyComponent={
          items === null && !error ? (
            <ActivityIndicator color={theme.color.icon.secondary} />
          ) : error ? (
            <Card>
              <AppText color="secondary">{error}</AppText>
              <Button label="Try again" variant="secondary" onPress={() => void load()} style={{ marginTop: theme.space[4] }} />
            </Card>
          ) : (
            <Card>
              <AppText color="secondary">Nothing saved yet. Tap the heart on any gear or lesson listing to keep it here.</AppText>
              <Button label="Browse the marketplace" variant="secondary" onPress={() => router.push('/marketplace')} style={{ marginTop: theme.space[4] }} />
            </Card>
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={theme.color.icon.secondary}
          />
        }
      />
    </Screen>
  );
}

function Row({ listing, onOpen, onUnsave }: { listing: Listing; onOpen: () => void; onUnsave: () => void }) {
  const theme = useTheme();
  const cover = listing.imageUrls[0];
  const detail = [listing.lesson ? lessonSummary(listing.lesson) : listing.locationText || null, listing.status === 'pending' ? statusLabel(listing) : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card padded={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${listing.title}, ${listingPriceText(listing)}${detail ? `, ${detail}` : ''}`}
          onPress={onOpen}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space[4], padding: theme.space[4], opacity: pressed ? theme.opacity.pressed : 1 })}
        >
          <View style={{ width: theme.space[11], height: theme.space[11], borderRadius: theme.radius.md, overflow: 'hidden', backgroundColor: theme.color.surface.sunken, alignItems: 'center', justifyContent: 'center' }}>
            {cover ? (
              <Image source={{ uri: sizedImageUrl(cover, 'thumb') }} style={{ width: '100%', height: '100%' }} contentFit="cover" accessibilityIgnoresInvertColors />
            ) : (
              <Ionicons name={listing.kind === 'lesson' ? 'school-outline' : 'image-outline'} size={theme.space[6]} color={theme.color.icon.disabled} />
            )}
          </View>
          <View style={{ flex: 1, gap: theme.space[1] }}>
            <AppText variant="bodyStrong" numberOfLines={2}>
              {listing.title}
            </AppText>
            <AppText variant="bodySmall" color="secondary" numberOfLines={2}>
              {listingPriceText(listing)}
              {detail ? ` · ${detail}` : ''}
            </AppText>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${listing.title} from saved`}
          hitSlop={theme.space[2]}
          onPress={onUnsave}
          style={({ pressed }) => ({ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center', marginRight: theme.space[2], opacity: pressed ? theme.opacity.pressed : 1 })}
        >
          <Ionicons name="heart" size={theme.space[6]} color={theme.color.icon.primary} />
        </Pressable>
      </View>
    </Card>
  );
}
