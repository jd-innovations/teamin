import React from 'react';

import { TabStack } from '@/components';
import { useListings } from '@/lib/listings';

export default function MarketplaceStack() {
  const { filter } = useListings();
  // "+" starts a lesson listing from the Lessons tab, gear otherwise.
  const lessons = filter.kind === 'lesson';
  return (
    <TabStack
      title="Marketplace"
      add={{ href: { pathname: '/listings/create', params: lessons ? { kind: 'lesson' } : {} }, label: lessons ? 'Offer lessons' : 'Sell an item' }}
    />
  );
}
