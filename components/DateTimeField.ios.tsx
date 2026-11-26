import { DatePicker, Host } from '@expo/ui/swift-ui';
import { datePickerStyle, labelsHidden } from '@expo/ui/swift-ui/modifiers';
import { requireOptionalNativeModule } from 'expo';
import React from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { TextDateTimeField, fromLocalDate, toLocalDate, type DateTimeFieldProps } from './DateTimeFieldBase';

export { fromLocalDate, toLocalDate, type DateTimeFieldProps } from './DateTimeFieldBase';

// ExpoUI ships in builds from 1.0.2 on; older builds keep the typed field.
const hasExpoUI = requireOptionalNativeModule('ExpoUI') !== null;

/** iOS: the native compact SwiftUI DatePicker (tap → calendar or time wheel), no typing. */
export function DateTimeField(props: DateTimeFieldProps) {
  const theme = useTheme();
  if (!hasExpoUI) return <TextDateTimeField {...props} />;

  const { label, mode, value, onChange, minDate, maxDate, hint, error, style } = props;
  const range =
    mode === 'date' && (minDate || maxDate)
      ? { start: minDate ? toLocalDate('date', minDate) : undefined, end: maxDate ? toLocalDate('date', maxDate) : undefined }
      : undefined;

  return (
    <View style={style}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: theme.space[3],
          minHeight: theme.layout.minTouchTarget,
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[2],
          backgroundColor: theme.color.surface.card,
          borderWidth: theme.borderWidth.thin,
          borderColor: error ? theme.color.border.strong : theme.color.border.default,
          borderRadius: theme.radius.md,
        }}
      >
        <AppText variant="label" color="secondary">
          {label}
        </AppText>
        <Host matchContents colorScheme={theme.scheme}>
          <DatePicker
            title={label}
            selection={toLocalDate(mode, value)}
            range={range}
            displayedComponents={[mode === 'date' ? 'date' : 'hourAndMinute']}
            onDateChange={(d) => onChange(fromLocalDate(mode, d))}
            modifiers={[datePickerStyle('compact'), labelsHidden()]}
          />
        </Host>
      </View>
      {error || hint ? (
        <AppText variant="caption" color={error ? 'primary' : 'tertiary'} style={{ marginTop: theme.space[2] }}>
          {error ?? hint}
        </AppText>
      ) : null}
    </View>
  );
}
