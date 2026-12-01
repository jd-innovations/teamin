import { Image } from 'expo-image';
import React from 'react';

import { useTheme } from '@/theme';

// The TeamIn wordmark (assets/brand). Brand colors live in the SVGs, like the Google mark.
const WORDMARK = require('../assets/brand/teamin-wordmark.svg');
const WORDMARK_LIGHT = require('../assets/brand/teamin-wordmark-light.svg');
const ASPECT = 914 / 151;

/** The TeamIn wordmark: black letters in light mode, white in dark mode, orange "!" in both. */
export function Logo({ height }: { height?: number }) {
  const theme = useTheme();
  const h = height ?? theme.space[8];
  return (
    <Image
      source={theme.scheme === 'dark' ? WORDMARK_LIGHT : WORDMARK}
      style={{ height: h, width: h * ASPECT }}
      contentFit="contain"
      accessibilityRole="image"
      accessibilityLabel="TeamIn"
    />
  );
}
