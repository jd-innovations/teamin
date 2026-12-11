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
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : '';
  return (first + last).toUpperCase();
}

/** Circular avatar: photo when available, monochrome initials otherwise. */
export function Avatar({ name, uri, size = 'md' }: AvatarProps) {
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
        backgroundColor: theme.color.surface.inverse,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppText variant={variant} color="inverse">
        {initials(name)}
      </AppText>
    </View>
  );
}
