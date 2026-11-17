import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View, useWindowDimensions } from 'react-native';

import { AppText, Avatar, BlockUserSheet, Button, Card, Location, ReportSheet, Screen } from '@/components';
import { CONDITION_LABEL, formatPrice, useListings, type Listing } from '@/lib/listings';
import { useMessages } from '@/lib/messages';
import { useSafety } from '@/lib/safety';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

export default function ListingDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { peek, getListing, markSold, remove } = useListings();
  const { openListingChat } = useMessages();
  const { user } = useSession();
  const { block, reportListing } = useSafety();
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);

  const [listing, setListing] = useState<Listing | null | undefined>(peek(id));
  const [busy, setBusy] = useState<'contact' | 'sold' | 'remove' | null>(null);

  useEffect(() => {
    let cancelled = false;
    getListing(id).then((fresh) => {
      if (!cancelled) setListing(fresh);
    });
    return () => {
      cancelled = true;
    };
  }, [id, getListing]);

  if (listing === undefined) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Listing' }} />
        <ActivityIndicator color={theme.color.icon.secondary} />
      </Screen>
    );
  }

  if (listing === null) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Listing' }} />
        <Card>
          <AppText variant="heading">Listing not found</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            It may have been sold or removed.
          </AppText>
        </Card>
      </Screen>
    );
  }

  const isSeller = listing.sellerId === user.id;
  const imageWidth = Math.min(width, theme.layout.contentMaxWidth) - theme.space[5] * 2;

  async function contactSeller() {
    setBusy('contact');
    try {
      const conversationId = await openListingChat(listing!.id);
      router.push({ pathname: '/conversations/[id]', params: { id: conversationId } });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: listing.title }} />

      {listing.imageUrls.length > 0 ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginBottom: theme.space[5] }}>
          {listing.imageUrls.map((uri, i) => (
            <Image
              key={uri}
              source={{ uri }}
              accessibilityLabel={`Photo ${i + 1} of ${listing.imageUrls.length}`}
              style={{ width: imageWidth, aspectRatio: 4 / 3, borderRadius: theme.radius.lg, marginRight: theme.space[3], backgroundColor: theme.color.surface.sunken }}
              contentFit="cover"
              transition={150}
            />
          ))}
        </ScrollView>
      ) : (
        <View style={{ aspectRatio: 4 / 3, borderRadius: theme.radius.lg, backgroundColor: theme.color.surface.sunken, alignItems: 'center', justifyContent: 'center', marginBottom: theme.space[5] }}>
          <Ionicons name="image-outline" size={theme.space[10]} color={theme.color.icon.disabled} />
        </View>
      )}

      <AppText variant="title">{formatPrice(listing.priceCents)}</AppText>
      <AppText variant="heading" style={{ marginBottom: theme.space[2] }}>
        {listing.title}
      </AppText>
      <AppText variant="bodySmall" color="secondary" style={{ marginBottom: theme.space[5] }}>
        {CONDITION_LABEL[listing.condition]} · {listing.categoryName}
        {listing.locationText ? ` · ${listing.locationText}` : ''}
        {listing.status !== 'active' ? ` · ${listing.status === 'sold' ? 'Sold' : 'Removed'}` : ''}
      </AppText>

      {listing.description ? (
        <Card style={{ marginBottom: theme.space[5] }}>
          <AppText>{listing.description}</AppText>
        </Card>
      ) : null}

      {listing.latitude !== null && listing.longitude !== null ? (
        <View style={{ marginBottom: theme.space[5] }}>
          <Location name={listing.locationText || 'Pickup area'} address="Approximate pickup area" latitude={listing.latitude} longitude={listing.longitude} approximate />
        </View>
      ) : null}

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], marginBottom: theme.space[5] }}>
        <Avatar name={listing.sellerName} uri={listing.sellerAvatarUrl} size="md" />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{listing.sellerName}</AppText>
          <AppText variant="bodySmall" color="secondary">
            {isSeller ? 'Your listing' : 'Seller'}
          </AppText>
        </View>
      </Card>

      {isSeller ? (
        <View style={{ gap: theme.space[3] }}>
          {listing.status === 'active' ? (
            <Button
              label="Mark as sold"
              variant="secondary"
              loading={busy === 'sold'}
              onPress={async () => {
                setBusy('sold');
                try {
                  await markSold(listing.id);
                  setListing({ ...listing, status: 'sold' });
                } finally {
                  setBusy(null);
                }
              }}
            />
          ) : null}
          {listing.status !== 'removed' ? (
            <Button
              label="Remove listing"
              variant="ghost"
              loading={busy === 'remove'}
              onPress={async () => {
                setBusy('remove');
                try {
                  await remove(listing.id);
                  router.back();
                } finally {
                  setBusy(null);
                }
              }}
            />
          ) : null}
        </View>
      ) : (
        <>
          <Button label="Message seller" onPress={() => void contactSeller()} loading={busy === 'contact'} disabled={listing.status !== 'active'} />
          <AppText variant="caption" color="tertiary" align="center" style={{ marginTop: theme.space[3] }}>
            Team Joined does not handle payment. Arrange pickup and payment with the seller directly.
          </AppText>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.space[2], marginTop: theme.space[5] }}>
            <Button label="Report listing" variant="ghost" size="sm" onPress={() => setReporting(true)} />
            <Button label="Block seller" variant="ghost" size="sm" onPress={() => setBlocking(true)} />
          </View>
          <ReportSheet
            visible={reporting}
            title="Report listing"
            quote={listing.title}
            onClose={() => setReporting(false)}
            onSubmit={(reason) => reportListing(listing.id, reason)}
          />
          <BlockUserSheet
            name={blocking ? listing.sellerName : null}
            onClose={() => setBlocking(false)}
            onConfirm={async () => {
              await block({ id: listing.sellerId, displayName: listing.sellerName, avatarUrl: listing.sellerAvatarUrl });
              router.back();
            }}
          />
        </>
      )}
    </Screen>
  );
}
