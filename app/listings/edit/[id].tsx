import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { haptics } from '@/lib/haptics';
import { AppText, Card, ListingForm, Screen } from '@/components';
import { listingErrorText, useListings, type Listing } from '@/lib/listings';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

/**
 * Edit a listing you posted. Sold and removed listings are locked (the database refuses too).
 * Changing the price posts a line into chats about the item.
 */
export default function EditListingScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { getListing, updateListing } = useListings();
  const [listing, setListing] = useState<Listing | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    getListing(id)
      .then((l) => active && setListing(l))
      .catch(() => active && setListing(null));
    return () => {
      active = false;
    };
  }, [id, getListing]);

  if (listing === undefined) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Edit listing' }} />
        <ActivityIndicator color={theme.color.icon.secondary} />
      </Screen>
    );
  }

  const editable = listing && listing.sellerId === user.id && listing.status !== 'sold' && listing.status !== 'removed';
  if (!listing || !editable) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Edit listing' }} />
        <Card>
          <AppText color="secondary">{listing ? "This listing can't be edited." : 'Listing not found.'}</AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Edit listing' }} />
      <ListingForm
        submitLabel="Save changes"
        kindLocked
        initial={{
          kind: listing.kind,
          lesson: listing.lesson,
          adultConfirmed: true,
          categoryId: listing.categoryId,
          title: listing.title,
          description: listing.description,
          priceCents: listing.priceCents,
          condition: listing.condition ?? undefined,
          locationText: listing.locationText,
          latitude: listing.latitude,
          longitude: listing.longitude,
          photos: listing.imageUrls.map((uri, i) => ({ uri, path: listing.imagePaths[i] ?? null })),
        }}
        onCancel={() => router.back()}
        onSubmit={async (values, onProgress) => {
          try {
            await updateListing(listing.id, values, (done, total) =>
              onProgress(total > 0 ? `Uploading photo ${Math.min(done + 1, total)} of ${total}` : null),
            );
            haptics.success();
            router.back();
          } catch (e) {
            throw new Error(listingErrorText(e));
          }
        }}
      />
    </Screen>
  );
}
