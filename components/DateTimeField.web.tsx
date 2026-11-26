import React, { useState } from 'react';
import { View } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { AppText } from './AppText';
import { type DateTimeFieldProps } from './DateTimeFieldBase';

export { fromLocalDate, toLocalDate, type DateTimeFieldProps } from './DateTimeFieldBase';

/**
 * Web: the browser's own date / time input, so people pick from its calendar or time list instead
 * of typing a format. Its value is already "yyyy-mm-dd" / "hh:mm", the same strings as iOS.
 */
export function DateTimeField({ label, mode, value, onChange, minDate, maxDate, hint, error, style }: DateTimeFieldProps) {
  const theme = useTheme();
  const { scale } = useFontScale();
  const [focused, setFocused] = useState(false);
  const body = theme.typography.body;

  return (
    <View style={style}>
      <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[2] }}>
        {label}
      </AppText>
      {React.createElement('input', {
        type: mode,
        value,
        min: mode === 'date' ? minDate : undefined,
        max: mode === 'date' ? maxDate : undefined,
        'aria-label': label,
        onChange: (e: { target: { value: string } }) => onChange(e.target.value),
        onFocus: () => setFocused(true),
        onBlur: () => setFocused(false),
        style: {
          boxSizing: 'border-box',
          width: '100%',
          minHeight: theme.layout.minTouchTarget,
          padding: `0 ${theme.space[4]}px`,
          fontFamily: 'inherit',
          fontSize: body.fontSize * scale,
          color: theme.color.text.primary,
          backgroundColor: theme.color.surface.card,
          border: `${theme.borderWidth.thin}px solid ${error ? theme.color.border.strong : focused ? theme.color.border.focus : theme.color.border.default}`,
          borderRadius: theme.radius.md,
          outline: 'none',
          colorScheme: theme.scheme,
        },
      })}
      {error || hint ? (
        <AppText variant="caption" color={error ? 'primary' : 'tertiary'} style={{ marginTop: theme.space[2] }}>
          {error ?? hint}
        </AppText>
      ) : null}
    </View>
  );
}
