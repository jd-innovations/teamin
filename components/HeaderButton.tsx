import { Ionicons } from '@expo/vector-icons';
import { Link, type Href } from 'expo-router';
import React from 'react';
import { Pressable } from 'react-native';

import { useTheme } from '@/theme';

export interface HeaderButtonProps {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  href: Href;
  accessibilityLabel: string;
}

/** Icon-only navigation button for header-right slots (Wallet, Settings). */
export function HeaderButton({ icon, href, accessibilityLabel }: HeaderButtonProps) {
  const theme = useTheme();

  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        hitSlop={theme.space[3]}
        style={({ pressed }) => ({
          minWidth: theme.layout.minTouchTarget,
          minHeight: theme.layout.minTouchTarget,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? theme.opacity.pressed : 1,
        })}
      >
        <Ionicons name={icon} size={theme.space[7]} color={theme.color.icon.primary} />
      </Pressable>
    </Link>
  );
}
