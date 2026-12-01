import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, TextInput, View, useWindowDimensions } from 'react-native';

import { AppText, Button, Card, CategoryChips, ListingCard, Screen } from '@/components';
import { haptics } from '@/lib/haptics';
import { categoryLabel, useListings, type ListingKind } from '@/lib/listings';
import { useFontScale, useTheme } from '@/theme';

export default function MarketplaceScreen() {
  const theme = useTheme();
  const { scale } = useFontScale();
  const { width } = useWindowDimensions();
  const { categories, listings, filter, setFilter, isLoading, isRefreshing, error, refresh, favoriteIds, toggleFavorite } = useListings();
  // /marketplace?kind=lesson opens the Lessons tab (links from banners and broadcasts).
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  useEffect(() => {
    if (kind === 'lesson' || kind === 'gear') setFilter((f) => (f.kind === kind ? f : { ...f, kind, categoryId: null }));
  }, [kind, setFilter]);

  // Two columns from tablet width up; one on phones so titles wrap comfortably at Extra Large.
  const columns = width >= 600 ? 2 : 1;
  const body = theme.typography.body;
  // One horizontal inset shared by the search box, chips and cards so their edges line up.
  const inset = columns > 1 ? theme.space[3] : theme.space[5];
  const lessons = filter.kind === 'lesson';
  const chipCategories = categories.map((c) => ({ ...c, name: categoryLabel(c.name, filter.kind) }));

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
            <View style={{ paddingHorizontal: theme.space[5], paddingTop: theme.space[4], gap: theme.space[3], paddingBottom: theme.space[4] }}>
              <KindSwitch value={filter.kind} onChange={(next) => setFilter({ ...filter, kind: next })} />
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
                  placeholder={lessons ? 'Search lessons and coaches' : 'Search equipment'}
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
            <View style={{ paddingBottom: theme.space[4] }}>
              <CategoryChips categories={chipCategories} value={filter.categoryId} onChange={(categoryId) => setFilter({ ...filter, categoryId })} />
            </View>
            <View style={{ gap: theme.space[2], paddingBottom: theme.space[3] }}>
              <ShortcutRow icon="pricetags-outline" label="My listings" hint="Renew, pause, sold" href="/listings/mine" />
              <ShortcutRow icon="heart-outline" label="Saved" hint="Gear and lessons" href="/listings/saved" />
            </View>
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
        ListEmptyComponent={isLoading ? <Loading /> : error ? <ErrorState message={error} onRetry={refresh} /> : <EmptyState hasFilter={Boolean(filter.query || filter.categoryId)} lessons={lessons} />}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={refresh} tintColor={theme.color.icon.secondary} />}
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

function EmptyState({ hasFilter, lessons }: { hasFilter: boolean; lessons: boolean }) {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[3], margin: theme.space[2] }}>
      <AppText variant="heading" align="center">
        {hasFilter ? 'No matches' : lessons ? 'No lessons listed yet' : 'Nothing listed yet'}
      </AppText>
      <AppText color="secondary" align="center">
        {hasFilter
          ? 'Try another search or category.'
          : lessons
            ? 'Coach a sport? Offer lessons with the plus button.'
            : 'Be the first to list gear with the plus button.'}
      </AppText>
    </Card>
  );
}

/** Entry to the seller's own listings (pending, sold, expired, renew). */
function ShortcutRow({ icon, label, hint, href }: { icon: 'pricetags-outline' | 'heart-outline'; label: string; hint?: string; href: '/listings/mine' | '/listings/saved' }) {
  const theme = useTheme();
  const router = useRouter();
  return (
    // The wrapper's space[3] bottom padding plus each card's space[2] top padding = the same 12pt gap as around the chips.
    <View style={{ paddingHorizontal: theme.space[5] }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(href)}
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
        <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.primary} />
        <AppText style={{ flex: 1 }}>{label}</AppText>
        {hint ? (
          <AppText variant="bodySmall" color="secondary">
            {hint}
          </AppText>
        ) : null}
        <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
      </Pressable>
    </View>
  );
}

/** Gear or Lessons: the marketplace shows one at a time (docs/lessons-design.md). */
function KindSwitch({ value, onChange }: { value: ListingKind; onChange: (kind: ListingKind) => void }) {
  const theme = useTheme();
  const options: { id: ListingKind; label: string; icon: 'pricetags-outline' | 'school-outline' }[] = [
    { id: 'gear', label: 'Gear', icon: 'pricetags-outline' },
    { id: 'lesson', label: 'Lessons', icon: 'school-outline' },
  ];
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', padding: theme.space[1], gap: theme.space[1], borderRadius: theme.radius.full, backgroundColor: theme.color.surface.sunken }}
    >
      {options.map((o) => {
        const selected = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              if (selected) return;
              haptics.selection();
              onChange(o.id);
            }}
            style={{
              flex: 1,
              flexDirection: 'row',
              gap: theme.space[2],
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: theme.layout.minTouchTarget - theme.space[1],
              borderRadius: theme.radius.full,
              borderWidth: theme.borderWidth.thin,
              borderColor: selected ? theme.color.border.subtle : 'transparent',
              backgroundColor: selected ? theme.color.surface.card : 'transparent',
            }}
          >
            <Ionicons name={o.icon} size={theme.space[5]} color={selected ? theme.color.icon.primary : theme.color.icon.secondary} />
            <AppText variant={selected ? 'bodyStrong' : 'body'} color={selected ? 'primary' : 'secondary'}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
