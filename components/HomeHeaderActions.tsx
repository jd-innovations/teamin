import React from 'react';
import { View } from 'react-native';

import { HeaderActivityButton } from './HeaderActivityButton';
import { HeaderMessagesButton } from './HeaderMessagesButton';

/**
 * Activity and Messages beside the Home greeting. iOS draws them as one Liquid Glass capsule
 * (HomeHeaderActions.ios.tsx); web and other platforms use the header buttons side by side.
 */
export function HomeHeaderActions() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <HeaderActivityButton />
      <HeaderMessagesButton />
    </View>
  );
}
