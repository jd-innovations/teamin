import { Image, type ImageSource } from 'expo-image';
import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

/**
 * A full-screen photo behind a screen (the sign-in court), with the theme's `photoScrim` gradient over it so text
 * stays readable: a white wash in light mode, a dark dim in dark mode. On a phone the photo is pinned to the bottom,
 * so the ground of the scene shows; in a wide window it is centered, or only the ground would show. The photo drifts
 * slowly in and back out on a loop (the tint stays still); skipped with Reduce Motion. Wrap a `Screen` with `background="none"` in it.
 * Decorative: hidden from screen readers.
 */
export function PhotoBackdrop({ source, children }: { source: ImageSource | number; children: React.ReactNode }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const zoom = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let cancelled = false;
    let anim: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled || reduce) return;
        const leg = (toValue: number) =>
          Animated.timing(zoom, { toValue, duration: theme.motion.backdropDrift, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
        anim = Animated.loop(Animated.sequence([leg(theme.motion.backdropZoom), leg(1)]));
        anim.start();
      });
    return () => {
      cancelled = true;
      anim?.stop();
    };
  }, [zoom, theme.motion.backdropDrift, theme.motion.backdropZoom]);
  // CSS gradients: the browser's background-image on web, React Native's own (new architecture) on iOS.
  const scrim = (Platform.OS === 'web' ? { backgroundImage: theme.color.photoScrim } : { experimental_backgroundImage: theme.color.photoScrim }) as ViewStyle;
  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background.secondary }}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: wide ? 'center' : 'bottom', transform: [{ scale: zoom }] }]}>
          <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={wide ? 'center' : 'bottom'} accessible={false} />
        </Animated.View>
        <View style={[StyleSheet.absoluteFill, scrim]} />
      </View>
      {children}
    </View>
  );
}
