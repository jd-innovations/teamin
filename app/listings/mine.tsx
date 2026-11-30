import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import { AppText, Button, Card, ChipGrid, Screen } from '@/components';
import { sizedImageUrl } from '@/lib/imageSize';
import { STATUS_LABEL, canRenew, daysLeft, listingErrorText, listingPriceText, statusLabel, useListings, type Listing, type ListingStatus } from '@/lib/listings';
import { useTheme } from '@/theme';

type Tab = Extract<ListingStatus, 'active' | 'pending' | 'sold' | 'expired'>;
const TABS: Tab[] = ['active', 'pending', 'sold', 'expired'];

/** The seller's own listings by status, with one-tap renew where it applies. */
export default function MyListingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { loadMine, changeStatus } = useListings();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('active');
  const [refreshing, setRefreshing] = useState(false);
  const [renewing, setRenewing] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await loadMine());
    } catch {
      setError('Could not load your listings.');
    }
  }, [loadMine]);

  // Reload when coming back from a listing, where the status may have changed.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const counts = Object.fromEntries(TABS.map((t) => [t, (items ?? []).filter((l) => l.status === t).length])) as Record<Tab, number>;
  const visible = (items ?? [])
    .filter((l) => l.status === tab)
    .sort((a, b) => (tab === 'active' || tab === 'pending' ? a.expiresAt.localeCompare(b.expiresAt) : b.createdAt.localeCompare(a.createdAt)));

  async function renew(listing: Listing) {
    setRenewing(listing.id);
    setRowError(null);
    try {
      await changeStatus(listing.id, 'renew');
      await load();
    } catch (e) {
      setRowError({ id: listing.id, text: listingErrorText(e) });
    } finally {
      setRenewing(null);
    }
  }

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <Stack.Screen options={{ title: 'My listings' }} />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={visible}
        keyExtractor={(l) => l.id}
        ListHeaderComponent={
          <View style={{ paddingTop: theme.space[4], paddingBottom: theme.space[4], gap: theme.space[4] }}>
            <Button label="Sell an item" onPress={() => router.push('/listings/create')} />
            <ChipGrid options={TABS.map((t) => ({ value: t, label: `${STATUS_LABEL[t]}${items ? ` (${counts[t]})` : ''}` }))} value={tab} onChange={(v) => setTab(v as Tab)} />
          </View>
        }
        renderItem={({ item }) => (
          <Row
            listing={item}
            renewing={renewing === item.id}
            error={rowError?.id === item.id ? rowError.text : null}
            onOpen={() => router.push({ pathname: '/listings/[id]', params: { id: item.id } })}
            onRenew={() => void renew(item)}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: theme.space[3] }} />}
        contentContainerStyle={{ paddingHorizontal: theme.space[5], paddingBottom: theme.space[6], flexGrow: 1 }}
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
              <AppText color="secondary">{EMPTY[tab]}</AppText>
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

const EMPTY: Record<Tab, string> = {
  active: 'Nothing for sale right now. Tap Sell an item to list something.',
  pending: 'Nothing on hold. Mark an item pending when a buyer commits, or pause a lesson listing.',
  sold: 'Nothing sold yet.',
  expired: 'No expired listings. Listings expire after 30 days unless you renew them.',
};

function hint(l: Listing): string {
  if (l.status === 'sold') return 'Sold';
  if (l.status === 'expired') return 'Expired · hidden from the marketplace';
  const left = daysLeft(l);
  return `${l.status === 'pending' ? `${statusLabel(l)} · ` : ''}${left <= 0 ? 'Expires today' : `Expires in ${left} day${left === 1 ? '' : 's'}`}`;
}

function Row({ listing, renewing, error, onOpen, onRenew }: { listing: Listing; renewing: boolean; error: string | null; onOpen: () => void; onRenew: () => void }) {
  const theme = useTheme();
  const cover = listing.imageUrls[0];
  const showRenew = canRenew(listing) && listing.status !== 'sold';
  return (
    <Card padded={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${listing.title}, ${listingPriceText(listing)}, ${hint(listing)}`}
        onPress={onOpen}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], padding: theme.space[4], opacity: pressed ? theme.opacity.pressed : 1 })}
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
          <AppText variant="bodySmall" color="secondary">
            {listingPriceText(listing)} · {hint(listing)}
          </AppText>
        </View>
        <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
      </Pressable>
      {showRenew || error ? (
        <View style={{ paddingHorizontal: theme.space[4], paddingBottom: theme.space[4], gap: theme.space[2] }}>
          {showRenew ? <Button label={listing.status === 'expired' ? 'Renew listing' : 'Renew for 30 days'} variant="secondary" size="sm" loading={renewing} onPress={onRenew} /> : null}
          {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        </View>
      ) : null}
    </Card>
  );
}
