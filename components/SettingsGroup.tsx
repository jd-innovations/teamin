import React from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface SettingsGroupProps {
  label?: string;
  children: React.ReactNode;
}

/** A small caption above a rounded card of rows (SettingsRow, pickers, toggles). */
export function SettingsGroup({ label, children }: SettingsGroupProps) {
  const theme = useTheme();
  return (
    <View style={{ marginBottom: theme.space[7], gap: theme.space[2] }}>
      {label ? (
        <AppText variant="label" color="secondary" style={{ paddingHorizontal: theme.space[4] }}>
          {label}
        </AppText>
      ) : null}
      <Card padded={false}>{children}</Card>
    </View>
  );
}
