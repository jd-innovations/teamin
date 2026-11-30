import React from 'react';

import { TabStack } from '@/components';

export default function MarketplaceStack() {
  // The header stays the same on both tabs (changing it rebuilds the native bar buttons and flickers); the create
  // screen reads the current tab itself to preselect Gear or Lessons.
  return <TabStack title="Marketplace" add={{ href: '/listings/create', label: 'Sell or offer lessons' }} />;
}
