import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';

import { useTheme } from '@/theme';

// The TeamIn wordmark (assets/brand). Brand colors live in the SVGs, like the Google mark.
const WORDMARK = require('../assets/brand/teamin-wordmark.svg');
const WORDMARK_LIGHT = require('../assets/brand/teamin-wordmark-light.svg');
// All-orange copy, shown through the moving glint windows.
const WORDMARK_SHINE = require('../assets/brand/teamin-wordmark-shine.svg');
const ASPECT = 914 / 151;

// Same glint as ShineText (the Home greeting): narrow windows at different strengths give the band soft edges
// without a gradient mask.
const SLICES = [
  { offset: 0, width: 8, opacity: 0.2 },
  { offset: 8, width: 12, opacity: 0.5 },
  { offset: 20, width: 16, opacity: 0.9 },
  { offset: 36, width: 12, opacity: 0.5 },
  { offset: 48, width: 8, opacity: 0.2 },
];
const BAND = 56;
const DURATION = 1500;
const DELAY = 450;

/**
 * The TeamIn wordmark: black letters in light mode, white in dark mode, orange "!" in both. With `shine`, an orange
 * glint sweeps across it when it appears; with `shineEvery` (ms) it sweeps again after that pause, for as long as the
 * logo is on screen. Skipped with Reduce Motion.
 */
export function Logo({ height, shine = false, shineEvery }: { height?: number; shine?: boolean; shineEvery?: number }) {
  const theme = useTheme();
  const h = height ?? theme.space[8];
  const w = h * ASPECT;
  const [done, setDone] = useState(!shine);
  const x = useRef(new Animated.Value(-BAND)).current;

  useEffect(() => {
    if (done) return;
    let cancelled = false;
    let anim: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) return setDone(true);
        const sweep = Animated.timing(x, { toValue: w + 4, duration: DURATION, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
        if (shineEvery) {
          // The loop puts the band back at the left edge before each sweep.
          anim = Animated.sequence([Animated.delay(DELAY), Animated.loop(Animated.sequence([sweep, Animated.delay(shineEvery)]))]);
          anim.start();
          return;
        }
        anim = Animated.sequence([Animated.delay(DELAY), sweep]);
        anim.start(({ finished }) => finished && !cancelled && setDone(true));
      });
    return () => {
      cancelled = true;
      anim?.stop();
    };
  }, [done, w, x, shineEvery]);

  return (
    <View style={{ width: w, height: h }}>
      <Image
        source={theme.scheme === 'dark' ? WORDMARK_LIGHT : WORDMARK}
        style={{ height: h, width: w }}
        contentFit="contain"
        accessibilityRole="image"
        accessibilityLabel="TeamIn"
      />
      {done ? null : (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, overflow: 'hidden' }}
        >
          {SLICES.map((s) => {
            const at = Animated.add(x, s.offset);
            return (
              <Animated.View
                key={s.offset}
                style={{ position: 'absolute', left: 0, top: 0, width: s.width, height: h, overflow: 'hidden', opacity: s.opacity, transform: [{ translateX: at }] }}
              >
                <Animated.View style={{ width: w, height: h, transform: [{ translateX: Animated.multiply(at, -1) }] }}>
                  <Image source={WORDMARK_SHINE} style={{ height: h, width: w }} contentFit="contain" accessible={false} />
                </Animated.View>
              </Animated.View>
            );
          })}
        </View>
      )}
    </View>
  );
}
