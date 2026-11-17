import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { storage } from '@/lib/storage';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

const KEY = 'hint.messageMenu';

/**
 * One-time tip that message actions (react, copy, report, block) live behind
 * a long-press (iPhone) or right-click (web). Dismissal is remembered.
 */
export function MenuHint() {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    void storage.getItem(KEY).then((value) => {
      if (active && value === null) setVisible(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!visible) return null;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        marginVertical: theme.space[3],
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        backgroundColor: theme.color.surface.elevated,
      }}
    >
      <AppText variant="caption" color="secondary" style={{ flex: 1 }}>
        {usesMouse() ? 'Right-click a message to react, copy, report or block.' : 'Press and hold a message to react, copy, report or block.'}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss tip"
        hitSlop={theme.space[3]}
        onPress={() => {
          setVisible(false);
          void storage.setItem(KEY, '1');
        }}
        style={{ minHeight: theme.layout.minTouchTarget, justifyContent: 'center' }}
      >
        <AppText variant="label">Got it</AppText>
      </Pressable>
    </View>
  );
}

/** Web on a desktop pointer gets the right-click wording; phones and tablets (and iOS) get press-and-hold. */
function usesMouse(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(pointer: fine)').matches;
}
