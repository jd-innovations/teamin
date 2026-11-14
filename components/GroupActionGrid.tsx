import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface GroupAction {
  key: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

export interface GroupActionGridProps {
  actions: GroupAction[];
}

/** Row of equal-width tiles linking to a group's sub-features (chat, schedule, roster). */
export function GroupActionGrid({ actions }: GroupActionGridProps) {
  const theme = useTheme();

  return (
    <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
      {actions.map((action) => (
        <Pressable
          key={action.key}
          onPress={action.onPress}
          disabled={action.disabled}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          style={({ pressed }) => ({
            flex: 1,
            alignItems: 'center',
            gap: theme.space[2],
            paddingVertical: theme.space[4],
            borderRadius: theme.radius.lg,
            borderWidth: theme.borderWidth.thin,
            borderColor: theme.color.border.subtle,
            backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
            opacity: action.disabled ? theme.opacity.disabled : 1,
          })}
        >
          <View
            style={{
              width: theme.space[9],
              height: theme.space[9],
              borderRadius: theme.radius.full,
              backgroundColor: theme.color.surface.inverse,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name={action.icon} size={theme.space[5]} color={theme.color.icon.inverse} />
          </View>
          <AppText variant="bodySmall">{action.label}</AppText>
        </Pressable>
      ))}
    </View>
  );
}
