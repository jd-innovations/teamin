import React from 'react';

import { TabStack } from '@/components';

export default function GroupsStack() {
  return <TabStack title="Groups" add={{ href: '/groups/create', label: 'Create group' }} />;
}
