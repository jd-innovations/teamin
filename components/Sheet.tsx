import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Bottom sheet on a dimmed backdrop. A visible close button sits top right, since
 * not everyone knows that tapping the backdrop (which also closes it) does that.
 * Lifts above the iOS keyboard so text fields inside stay visible.
 * No animation: react-native-web keeps an animated Modal mounted until
 * animationend, which some embedded browsers never fire.
 */
export function Sheet({ visible, onClose, children }: SheetProps) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: theme.color.overlay, justifyContent: 'flex-end' }}>
          <Pressable
            onPress={() => undefined}
            style={{
              backgroundColor: theme.color.surface.elevated,
              borderTopLeftRadius: theme.radius.xl,
              borderTopRightRadius: theme.radius.xl,
              padding: theme.space[6],
              // Room for the close button above the content, so it never covers a heading.
              paddingTop: theme.space[9] + theme.space[3],
              paddingBottom: theme.space[8],
              gap: theme.space[4],
              width: '100%',
              maxWidth: theme.layout.contentMaxWidth,
              alignSelf: 'center',
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={theme.space[2]}
              style={({ pressed }) => ({
                position: 'absolute',
                top: theme.space[3],
                right: theme.space[3],
                width: theme.layout.minTouchTarget,
                height: theme.layout.minTouchTarget,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? theme.opacity.pressed : 1,
              })}
            >
              <View
                style={{
                  width: theme.space[8] + theme.space[2],
                  height: theme.space[8] + theme.space[2],
                  borderRadius: theme.radius.full,
                  backgroundColor: theme.color.background.secondary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="close" size={theme.space[6]} color={theme.color.icon.primary} />
              </View>
            </Pressable>
            {children}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
