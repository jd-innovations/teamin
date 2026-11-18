import { useRouter } from 'expo-router';
import React from 'react';

import { haptics } from '@/lib/haptics';
import { ListingForm, Screen } from '@/components';
import { imageUploadErrorText, isImageUploadError } from '@/lib/imageUpload';
import { useListings } from '@/lib/listings';

export default function CreateListingScreen() {
  const router = useRouter();
  const { createListing } = useListings();

  return (
    <Screen background="secondary">
      <ListingForm
        submitLabel="Post listing"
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
            throw new Error(isImageUploadError(e) ? imageUploadErrorText(e) : 'Could not post the listing. Check your connection and try again.');
          }
        }}
      />
    </Screen>
  );
}
