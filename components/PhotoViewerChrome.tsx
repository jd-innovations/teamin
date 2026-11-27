import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface PhotoViewerChromeProps {
  index: number;
  count: number;
  onClose: () => void;
  /** Web only: previous / next buttons beside the photo. */
  onPrev?: () => void;
  onNext?: () => void;
}

/** Close button, "2 of 5" counter and (web) arrows, drawn over the photo viewer on both platforms. */
export function PhotoViewerChrome({ index, count, onClose, onPrev, onNext }: PhotoViewerChromeProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const button = {
    width: theme.space[10],
    height: theme.space[10],
    borderRadius: theme.radius.full,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };

  return (
    <>
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: insets.top + theme.space[2],
          left: theme.space[4],
          right: theme.space[4],
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <AppText variant="label" color="onOverlay">
          {count > 1 ? `${index + 1} of ${count}` : ''}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close photo"
          onPress={onClose}
          hitSlop={theme.space[2]}
          style={({ pressed }) => ({ ...button, backgroundColor: theme.color.overlay, opacity: pressed ? theme.opacity.pressed : 1 })}
        >
          <Ionicons name="close" size={theme.space[6]} color={theme.color.icon.onOverlay} />
        </Pressable>
      </View>

      {onPrev && index > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous photo"
          onPress={onPrev}
          style={({ pressed }) => ({
            ...button,
            position: 'absolute',
            left: theme.space[4],
            top: '50%',
            backgroundColor: theme.color.overlay,
            opacity: pressed ? theme.opacity.pressed : 1,
          })}
        >
          <Ionicons name="chevron-back" size={theme.space[6]} color={theme.color.icon.onOverlay} />
        </Pressable>
      ) : null}
      {onNext && index < count - 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next photo"
          onPress={onNext}
          style={({ pressed }) => ({
            ...button,
            position: 'absolute',
            right: theme.space[4],
            top: '50%',
            backgroundColor: theme.color.overlay,
            opacity: pressed ? theme.opacity.pressed : 1,
          })}
        >
          <Ionicons name="chevron-forward" size={theme.space[6]} color={theme.color.icon.onOverlay} />
        </Pressable>
      ) : null}
    </>
  );
}
