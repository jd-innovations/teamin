import { Image, type ImageSource } from 'expo-image';
import React from 'react';
import { Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

/**
 * A full-screen photo behind a screen (the sign-in court), with the theme's `photoScrim` gradient over it so text
 * stays readable: a white wash in light mode, a dark dim in dark mode. On a phone the photo is pinned to the bottom,
 * so the ground of the scene shows; in a wide window it is centered, or only the ground would show. Wrap a `Screen` with `background="none"` in it.
 * Decorative: hidden from screen readers.
 */
export function PhotoBackdrop({ source, children }: { source: ImageSource | number; children: React.ReactNode }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  // CSS gradients: the browser's background-image on web, React Native's own (new architecture) on iOS.
  const scrim = (Platform.OS === 'web' ? { backgroundImage: theme.color.photoScrim } : { experimental_backgroundImage: theme.color.photoScrim }) as ViewStyle;
  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background.secondary }}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={width > height ? 'center' : 'bottom'} accessible={false} />
        <View style={[StyleSheet.absoluteFill, scrim]} />
      </View>
      {children}
    </View>
  );
}
