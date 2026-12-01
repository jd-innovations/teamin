import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type LayoutChangeEvent } from 'react-native';

import { AppText } from './AppText';
import type { SemanticColors, TypographyRole } from '@/theme';

type TextColor = keyof SemanticColors['text'];

export interface ShineTextProps {
  text: string;
  variant?: TypographyRole;
  color?: TextColor;
  /** Optional tail in another color (the Home greeting's orange "!"). */
  suffix?: { text: string; color: TextColor };
  /** Color of the glint. Defaults to the brand accent. */
  shineColor?: TextColor;
  /** Wait before the sweep starts, in ms. */
  delay?: number;
  /** Change this to play the sweep again (Home bumps it every time the tab comes into focus). */
  playKey?: number;
}

// The glint is a few narrow windows side by side, each showing a copy of the text in the shine color at a different
// strength, so the band has soft edges without a gradient (which would need a native mask view on iOS).
const SLICES = [
  { offset: 0, width: 8, opacity: 0.2 },
  { offset: 8, width: 12, opacity: 0.5 },
  { offset: 20, width: 16, opacity: 0.9 },
  { offset: 36, width: 12, opacity: 0.5 },
  { offset: 48, width: 8, opacity: 0.2 },
];
const BAND = 56;
const DURATION = 1500;

/**
 * Text with a light that sweeps across it when it appears, and again whenever `playKey` changes (the Home greeting). Only the letters light up, never
 * the background. Each window moves right while the text inside it moves left by the same amount, so the copy stays
 * exactly over the real text. Skipped when Reduce Motion is on. Decorative: screen readers see only the plain text.
 */
export function ShineText({ text, variant = 'display', color = 'primary', suffix, shineColor = 'brand', delay = 450, playKey = 0 }: ShineTextProps) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [done, setDone] = useState(false);
  const x = useRef(new Animated.Value(-BAND)).current;

  // A new playKey restarts the sweep.
  useEffect(() => {
    setDone(false);
  }, [playKey]);

  useEffect(() => {
    if (!size || done) return;
    let cancelled = false;
    let anim: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          setDone(true);
          return;
        }
        x.setValue(-BAND);
        anim = Animated.timing(x, {
          toValue: size.width + 4,
          duration: DURATION,
          delay,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        });
        anim.start(({ finished }) => finished && !cancelled && setDone(true));
      });
    return () => {
      cancelled = true;
      anim?.stop();
    };
  }, [size, done, delay, x]);

  const content = (tint: TextColor | null) => (
    <AppText variant={variant} color={tint ?? color}>
      {text}
      {suffix ? (
        <AppText variant={variant} color={tint ?? suffix.color}>
          {suffix.text}
        </AppText>
      ) : null}
    </AppText>
  );

  function onLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    if (!size || size.width !== width || size.height !== height) setSize({ width, height });
  }

  return (
    <View>
      <View onLayout={onLayout}>{content(null)}</View>
      {size && !done ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          style={{ position: 'absolute', left: 0, top: 0, width: size.width, height: size.height, overflow: 'hidden' }}
        >
          {SLICES.map((s) => {
            const at = Animated.add(x, s.offset);
            return (
              <Animated.View
                key={s.offset}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: s.width,
                  height: size.height,
                  overflow: 'hidden',
                  opacity: s.opacity,
                  transform: [{ translateX: at }],
                }}
              >
                <Animated.View style={{ width: size.width, transform: [{ translateX: Animated.multiply(at, -1) }] }}>
                  {content(shineColor)}
                </Animated.View>
              </Animated.View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
