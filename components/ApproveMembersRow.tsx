import React from 'react';
import { Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Toggle } from './Toggle';

export interface ApproveMembersRowProps {
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
  showDivider?: boolean;
}

/** "Approve new members" switch (team admins), on the team screen and the Change code screen. */
export function ApproveMembersRow({ on, onToggle, disabled = false, showDivider = false }: ApproveMembersRowProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel="Approve new members"
      disabled={disabled}
      onPress={() => {
        haptics.selection();
        onToggle();
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        padding: theme.space[5],
        borderBottomWidth: showDivider ? theme.borderWidth.thin : 0,
        borderBottomColor: theme.color.border.subtle,
        opacity: disabled ? theme.opacity.disabled : 1,
      }}
    >
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <AppText variant="bodyStrong">Approve new members</AppText>
        <AppText variant="bodySmall" color="secondary">
          People who use the code or link wait until an admin lets them in.
        </AppText>
      </View>
      <Toggle on={on} />
    </Pressable>
  );
}
