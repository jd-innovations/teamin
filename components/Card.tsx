import React from 'react';
import { View, type ViewProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

export interface CardProps extends Omit<ViewProps, 'style'> {
  /** "card" is the default raised surface; "sunken" is an inset well; "elevated" floats (sheets, popovers). */
  variant?: 'card' | 'sunken' | 'elevated';
  /** Inner padding on/off. Off when the card contains its own full-bleed content (e.g. an image). */
  padded?: boolean;
  /** Layout-only overrides (margins, flex, width). Not for colors, radius or padding. */
  style?: Omit<ViewStyle, 'backgroundColor' | 'borderColor' | 'borderWidth' | 'borderRadius' | 'padding'>;
}

/**
 * Standard content container. Surface color, border and radius all come from
 * tokens so every card in the app looks identical in both themes.
 */
export function Card({ variant = 'card', padded = true, style, ...rest }: CardProps) {
  const theme = useTheme();

  const backgroundColor = theme.color.surface[variant];
  const borderColor = variant === 'sunken' ? 'transparent' : theme.color.border.subtle;

  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor,
          borderColor,
          borderWidth: theme.borderWidth.thin,
          borderRadius: theme.radius.lg,
          padding: padded ? theme.space[5] : theme.space[0],
          overflow: 'hidden',
        },
        style,
      ]}
    />
  );
}
