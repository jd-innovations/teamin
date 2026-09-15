import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components';
import { listListings, setListingStatus, type AdminListing } from '@/lib/admin';
import { formatEventDate } from '@/lib/format';
import { formatPrice } from '@/lib/listings';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

export default function AdminListings() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listListings);
  const [showRemoved, setShowRemoved] = useState(false);

  const visible = (data ?? []).filter((l) => showRemoved || l.status !== 'removed');

  return (
    <Screen background="secondary">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.space[5] }}>
        <AppText variant="title">Marketplace</AppText>
        <Button label={showRemoved ? 'Hide removed' : 'Show removed'} variant="secondary" size="sm" onPress={() => setShowRemoved((v) => !v)} />
      </View>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={refresh} style={{ marginTop: theme.space[4] }} />
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {visible.map((l) => (
            <ListingRow key={l.id} listing={l} onChanged={refresh} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function ListingRow({ listing, onChanged }: { listing: AdminListing; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);

  async function set(status: AdminListing['status']) {
    setBusy(true);
    try {
      await setListingStatus(listing.id, status);
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">{listing.title}</AppText>
        <AppText variant="bodySmall" color="secondary">
          {formatPrice(listing.priceCents)} · {listing.categoryName} · {listing.sellerName} · {formatEventDate(listing.createdAt)} · {listing.status}
        </AppText>
      </View>
      {listing.status === 'removed' ? (
        <Button label="Restore" variant="secondary" size="sm" loading={busy} onPress={() => void set('active')} />
      ) : (
        <Button label="Remove" variant="secondary" size="sm" loading={busy} onPress={() => void set('removed')} />
      )}
    </Card>
  );
}
