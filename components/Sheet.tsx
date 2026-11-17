import React from 'react';
import { Modal, Pressable } from 'react-native';

import { useTheme } from '@/theme';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Bottom sheet on a dimmed backdrop; tapping the backdrop closes it.
 * No animation: react-native-web keeps an animated Modal mounted until
 * animationend, which some embedded browsers never fire.
 */
export function Sheet({ visible, onClose, children }: SheetProps) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: theme.color.overlay, justifyContent: 'flex-end' }}>
        <Pressable
          onPress={() => undefined}
          style={{
            backgroundColor: theme.color.surface.elevated,
            borderTopLeftRadius: theme.radius.xl,
            borderTopRightRadius: theme.radius.xl,
            padding: theme.space[6],
            paddingBottom: theme.space[8],
            gap: theme.space[4],
            width: '100%',
            maxWidth: theme.layout.contentMaxWidth,
            alignSelf: 'center',
          }}
        >
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
