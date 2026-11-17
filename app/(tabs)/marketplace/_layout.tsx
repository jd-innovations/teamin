import React from 'react';

import { TabStack } from '@/components';

export default function MarketplaceStack() {
  return <TabStack title="Marketplace" add={{ href: '/listings/create', label: 'Sell an item' }} />;
}
