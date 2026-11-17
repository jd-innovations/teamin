import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, ChipGrid, Screen } from '@/components';
import { listOffers, type AdminOffer, type AdminOfferStatus } from '@/lib/admin';
import { formatEventDate } from '@/lib/format';
import { formatPrice } from '@/lib/listings';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

const FILTERS: { value: AdminOfferStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'countered', label: 'Countered' },
  { value: 'declined', label: 'Declined' },
  { value: 'withdrawn', label: 'Withdrawn' },
  { value: 'expired', label: 'Expired' },
];

/**
 * Marketplace offers, read-only. Offers carry no money (payment is in person), so there is nothing
 * to refund or reverse; this is for context when a listing or person is reported.
 */
export default function AdminOffers() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listOffers);
  const [filter, setFilter] = useState<AdminOfferStatus | 'all'>('all');

  const visible = (data ?? []).filter((o) => filter === 'all' || o.status === filter);

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Offers
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        Price offers made in marketplace chats. Read-only: no money moves through the app. To act on a problem, remove the listing or ban
        the person from Marketplace or Users.
      </AppText>
      <View style={{ marginBottom: theme.space[5] }}>
        <ChipGrid options={FILTERS} value={filter} onChange={(v) => setFilter(v as AdminOfferStatus | 'all')} />
      </View>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={refresh} style={{ marginTop: theme.space[4] }} />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <AppText color="secondary">No offers yet.</AppText>
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {visible.map((o) => (
            <OfferRow key={o.id} offer={o} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function OfferRow({ offer }: { offer: AdminOffer }) {
  const theme = useTheme();
  const from = offer.madeBy === 'buyer' ? offer.buyerName : offer.sellerName;
  const to = offer.madeBy === 'buyer' ? offer.sellerName : offer.buyerName;
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <AppText variant="bodyStrong">
          {formatPrice(offer.amountCents)} for {offer.listingTitle}
        </AppText>
        <AppText variant="bodySmall" color="secondary">
          {from} → {to} · asking {formatPrice(offer.askingCents)} · {formatEventDate(offer.createdAt)}
          {offer.listingStatus !== 'active' ? ` · listing ${offer.listingStatus}` : ''}
        </AppText>
      </View>
      <AppText variant="label" color="secondary">
        {offer.status.toUpperCase()}
      </AppText>
    </Card>
  );
}
