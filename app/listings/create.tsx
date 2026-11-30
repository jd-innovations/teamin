import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';

import { haptics } from '@/lib/haptics';
import { ListingForm, Screen } from '@/components';
import { listingErrorText, useListings } from '@/lib/listings';

export default function CreateListingScreen() {
  const router = useRouter();
  const { createListing, filter } = useListings();
  // Preselect Lessons from a ?kind=lesson link, or when "+" was tapped on the Lessons tab.
  const { kind } = useLocalSearchParams<{ kind?: string }>();

  return (
    <Screen background="secondary">
      <ListingForm
        submitLabel="Post listing"
        initial={(kind ?? filter.kind) === 'lesson' ? { kind: 'lesson' } : undefined}
        onCancel={() => router.back()}
        onSubmit={async (values, onProgress) => {
          try {
            const listing = await createListing(
              { ...values, imageUris: values.photos.map((p) => p.uri) },
              (done, total) => onProgress(total > 0 ? `Uploading photo ${Math.min(done + 1, total)} of ${total}` : null),
            );
            haptics.success();
            router.replace({ pathname: '/listings/[id]', params: { id: listing.id } });
          } catch (e) {
            throw new Error(listingErrorText(e));
          }
        }}
      />
    </Screen>
  );
}
