import React, { useState } from 'react';
import { Platform, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { AppText } from './AppText';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  label: string;
  /** Helper text under the field; replaced by `error` when set. */
  hint?: string;
  error?: string;
  /** Layout-only overrides for the wrapper. */
  style?: Omit<ViewStyle, 'backgroundColor' | 'padding'>;
}

/** Labeled text input. Colors, radius, and type all come from tokens. */
export function TextField({ label, hint, error, style, multiline, editable = true, ...rest }: TextFieldProps) {
  const theme = useTheme();
  const { scale } = useFontScale();
  const [focused, setFocused] = useState(false);
  const body = theme.typography.body;

  const borderColor = error ? theme.color.border.strong : focused ? theme.color.border.focus : theme.color.border.default;

  return (
    <View style={style}>
      <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[2] }}>
        {label}
      </AppText>
      <TextInput
        {...rest}
        multiline={multiline}
        editable={editable}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        placeholderTextColor={theme.color.text.tertiary}
        accessibilityLabel={label}
        style={{
          color: theme.color.text.primary,
          fontSize: body.fontSize * scale,
          lineHeight: body.lineHeight * scale,
          backgroundColor: theme.color.surface.card,
          borderColor,
          borderWidth: theme.borderWidth.thin,
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[4],
          minHeight: multiline ? theme.layout.minTouchTarget * 2 : theme.layout.minTouchTarget,
          textAlignVertical: multiline ? 'top' : 'center',
          opacity: editable ? 1 : theme.opacity.disabled,
          // Web: suppress the browser's default focus ring; the focus border above replaces it.
          ...(Platform.OS === 'web' ? { outlineWidth: 0 } : null),
        }}
      />
      {error || hint ? (
        <AppText variant="caption" color={error ? 'primary' : 'tertiary'} style={{ marginTop: theme.space[2] }}>
          {error ?? hint}
        </AppText>
      ) : null}
    </View>
  );
}
