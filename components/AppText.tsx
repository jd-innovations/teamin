import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';

import { useFontScale, useTheme, type SemanticColors, type TypographyRole } from '@/theme';

type TextColor = keyof SemanticColors['text'];

export interface AppTextProps extends Omit<TextProps, 'style' | 'role'> {
  /** Typography variant from the semantic type scale. Defaults to "body". Named "variant" because "role" is RN's accessibility prop. */
  variant?: TypographyRole;
  /** Semantic text color. Defaults to "primary". */
  color?: TextColor;
  /** A text color taken from another semantic token group (e.g. `theme.color.eventKind.game.text`). Wins over `color`. */
  tint?: string;
  align?: TextStyle['textAlign'];
  /** Escape hatch for layout-only overrides (margins, flex). Not for colors or sizes. */
  style?: Omit<TextStyle, 'color' | 'fontSize' | 'lineHeight' | 'fontWeight' | 'fontFamily'>;
}

/**
 * The only way text should be rendered in the app. Applies the semantic type
 * role, the semantic color, and the user's font-scale multiplier. OS Dynamic
 * Type is honored via RN's default allowFontScaling; the in-app multiplier
 * stacks on top of it.
 */
export function AppText({ variant = 'body', color = 'primary', tint, align, style, ...rest }: AppTextProps) {
  const theme = useTheme();
  const { scale } = useFontScale();
  const type = theme.typography[variant];

  return (
    <Text
      {...rest}
      style={[
        {
          color: tint ?? theme.color.text[color],
          fontSize: type.fontSize * scale,
          lineHeight: type.lineHeight * scale,
          fontWeight: type.fontWeight,
          textAlign: align,
        },
        style,
      ]}
    />
  );
}
