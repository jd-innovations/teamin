import React from 'react';

import { TabStack } from '@/components';

export default function ScheduleStack() {
  return <TabStack title="Schedule" add={{ href: '/events/create', label: 'New event' }} />;
}
