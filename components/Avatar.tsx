import React from 'react';
import { Image } from 'expo-image';
import { View } from 'react-native';

import { sizedImageUrl } from '@/lib/imageSize';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface AvatarProps {
  name: string;
  /** User photo. Photos are the one source of color in the UI, so they render untinted. */
  uri?: string | null;
  size?: 'sm' | 'md' | 'lg';
  /** Fill behind the initials when there's no photo (a `color.teamTint` value); white initials on it. Monochrome if unset. */
  tint?: string;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : '';
  return (first + last).toUpperCase();
}

/** Circular avatar: photo when available, initials otherwise (monochrome, or on `tint`). */
export function Avatar({ name, uri, size = 'md', tint }: AvatarProps) {
  const theme = useTheme();
  const dimension = size === 'sm' ? theme.space[8] : size === 'md' ? theme.space[9] : theme.space[11];
  const variant = size === 'lg' ? 'heading' : size === 'md' ? 'label' : 'caption';

  if (uri) {
    return (
      <Image
        source={{ uri: sizedImageUrl(uri, 'avatar') }}
        accessibilityLabel={name}
        style={{ width: dimension, height: dimension, borderRadius: theme.radius.full }}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={uri}
      />
    );
  }

  return (
    <View
      accessibilityLabel={name}
      style={{
        width: dimension,
        height: dimension,
        borderRadius: theme.radius.full,
        backgroundColor: tint ?? theme.color.surface.inverse,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppText variant={variant} color={tint ? 'onOverlay' : 'inverse'}>
        {initials(name)}
      </AppText>
    </View>
  );
}
