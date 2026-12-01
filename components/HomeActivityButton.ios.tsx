import { Button, Host, Image } from '@expo/ui/swift-ui';
import { buttonStyle, frame, glassEffect } from '@expo/ui/swift-ui/modifiers';
import { requireOptionalNativeModule } from 'expo';
import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { useActivity } from '@/lib/activity';
import { useTheme } from '@/theme';

import { HeaderActivityButton } from './HeaderActivityButton';
import { IconCountBadge } from './IconCountBadge';

// ExpoUI ships in builds from 1.0.2 on; older builds keep the plain header button.
const hasExpoUI = requireOptionalNativeModule('ExpoUI') !== null;

/** The Activity bell on Home, drawn like HomeMessagesButton: a Liquid Glass circle with the `bell` symbol. */
export function HomeActivityButton() {
  const theme = useTheme();
  const router = useRouter();
  const { unread } = useActivity();
  if (!hasExpoUI) return <HeaderActivityButton />;

  return (
    <View accessible accessibilityRole="button" accessibilityLabel={unread > 0 ? `Activity, ${unread} new` : 'Activity'} onAccessibilityTap={() => router.push('/activity')}>
      <Host matchContents colorScheme={theme.scheme}>
        <Button onPress={() => router.push('/activity')} modifiers={[buttonStyle('plain')]}>
          <Image
            systemName="bell"
            size={theme.space[6]}
            color={theme.color.icon.primary}
            modifiers={[
              frame({ width: theme.layout.minTouchTarget, height: theme.layout.minTouchTarget }),
              glassEffect({ glass: { variant: 'regular', interactive: true }, shape: 'circle' }),
            ]}
          />
        </Button>
      </Host>
      <IconCountBadge count={unread} />
    </View>
  );
}
