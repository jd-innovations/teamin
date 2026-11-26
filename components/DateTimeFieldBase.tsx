import React from 'react';
import { type ViewStyle } from 'react-native';

import { TextField } from './TextField';

export interface DateTimeFieldProps {
  label: string;
  /** 'date' edits a "yyyy-mm-dd" string; 'time' edits a 24-hour "hh:mm" string. */
  mode: 'date' | 'time';
  value: string;
  onChange: (value: string) => void;
  /** Earliest selectable day ("yyyy-mm-dd"), date mode only. */
  minDate?: string;
  /** Latest selectable day ("yyyy-mm-dd"), date mode only. */
  maxDate?: string;
  hint?: string;
  error?: string;
  /** Layout-only overrides for the wrapper. */
  style?: Omit<ViewStyle, 'backgroundColor' | 'padding'>;
}

/**
 * Shared pieces of DateTimeField. This file has no .ios/.web variants on purpose: importing
 * './DateTimeField' from DateTimeField.ios.tsx resolves back to that same file, so the platform
 * files import from here instead.
 *
 * TextDateTimeField is the typed fallback for other platforms and for iOS builds without the
 * ExpoUI native module.
 */
export function TextDateTimeField({ label, mode, value, onChange, hint, error, style }: DateTimeFieldProps) {
  return (
    <TextField
      label={label}
      value={value}
      onChangeText={onChange}
      placeholder={mode === 'date' ? 'yyyy-mm-dd' : 'hh:mm'}
      hint={hint}
      error={error}
      autoCapitalize="none"
      keyboardType="numbers-and-punctuation"
      style={style}
    />
  );
}

/** "yyyy-mm-dd" + "hh:mm" as a local Date (today / midnight fill in what's missing or invalid). */
export function toLocalDate(mode: 'date' | 'time', value: string): Date {
  const now = new Date();
  if (mode === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0);
  }
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  return m ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(m[1]), Number(m[2])) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 18, 0);
}

/** A local Date back to "yyyy-mm-dd" or "hh:mm". */
export function fromLocalDate(mode: 'date' | 'time', d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return mode === 'date' ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
