import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, Platform, Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface SwipeAction {
  label: string;
  onPress: () => void;
  /** "primary" is the solid (inverse) action; "secondary" the quiet one. */
  tone?: 'primary' | 'secondary';
}

export interface SwipeRowProps {
  actions: SwipeAction[];
  children: React.ReactNode;
}

/**
 * Swipe left to reveal actions (inbox: Mute, Archive). Built on PanResponder,
 * so it needs no native gesture library. Horizontal drags only; vertical
 * scrolling passes through. The same actions are also offered on long-press by
 * the screen, since a mouse can't swipe.
 */
export function SwipeRow({ actions, children }: SwipeRowProps) {
  const theme = useTheme();
  const actionWidth = theme.space[11] + theme.space[5];
  const width = actionWidth * actions.length;
  const x = useRef(new Animated.Value(0)).current;
  const isOpen = useRef(false);

  const settle = (open: boolean) => {
    if (open && !isOpen.current) haptics.tap();
    isOpen.current = open;
    Animated.spring(x, { toValue: open ? -width : 0, useNativeDriver: Platform.OS !== 'web', bounciness: 0 }).start();
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_e, g) => {
          const base = isOpen.current ? -width : 0;
          x.setValue(Math.min(0, Math.max(-width, base + g.dx)));
        },
        onPanResponderRelease: (_e, g) => {
          const base = isOpen.current ? -width : 0;
          settle(base + g.dx < -width / 2);
        },
        onPanResponderTerminate: () => settle(isOpen.current),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width],
  );

  return (
    <View style={{ overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
        {actions.map((a) => {
          const primary = a.tone === 'primary';
          return (
            <Pressable
              key={a.label}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              onPress={() => {
                settle(false);
                a.onPress();
              }}
              style={{
                width: actionWidth,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: primary ? theme.color.surface.inverse : theme.color.surface.sunken,
              }}
            >
              <AppText variant="label" color={primary ? 'inverse' : 'primary'}>
                {a.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <Animated.View style={{ transform: [{ translateX: x }], backgroundColor: theme.color.surface.card }} {...responder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}
