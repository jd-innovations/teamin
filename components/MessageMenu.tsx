import React, { useCallback, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';

import type { Message } from '@/lib/messages';
import { REACTION_CHOICES } from '@/lib/messages';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { MessageMenuProvider } from './messageMenuContext';

export interface MessageMenuAction {
  key: 'react' | 'copy' | 'report' | 'block' | 'delete';
  label: string;
  destructive?: boolean;
}

export interface MessageMenuProps {
  message: Message;
  actions: MessageMenuAction[];
  onAction: (key: MessageMenuAction['key'], emoji?: string) => void;
  children: React.ReactElement;
}

/**
 * Web / default: right-click (or long-press) opens a small popover with the
 * reaction row and the same actions the native iOS menu offers. iOS uses
 * MessageMenu.ios.tsx. The wrapped child is the message bubble.
 */
export function MessageMenu({ actions, onAction, children }: MessageMenuProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const openMenu = useCallback(() => setOpen(true), []);

  const webProps =
    Platform.OS === 'web'
      ? {
          onContextMenu: (e: { preventDefault: () => void }) => {
            e.preventDefault();
            setOpen(true);
          },
        }
      : {};

  function pick(key: MessageMenuAction['key'], emoji?: string) {
    setOpen(false);
    onAction(key, emoji);
  }

  return (
    <>
      <MessageMenuProvider value={openMenu}>
        <Pressable onLongPress={openMenu} delayLongPress={300} accessibilityHint="Long press for options" {...webProps}>
          {children}
        </Pressable>
      </MessageMenuProvider>
      {/* No animation: react-native-web keeps an animated Modal mounted until animationend, which some embedded browsers never fire. */}
      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityLabel="Close menu"
          onPress={() => setOpen(false)}
          style={{ flex: 1, backgroundColor: theme.color.overlay, justifyContent: 'center', alignItems: 'center', padding: theme.space[6] }}
        >
          <View
            accessibilityRole="menu"
            style={{
              width: '100%',
              maxWidth: theme.layout.contentMaxWidth / 2,
              backgroundColor: theme.color.surface.elevated,
              borderRadius: theme.radius.lg,
              borderWidth: theme.borderWidth.thin,
              borderColor: theme.color.border.default,
              overflow: 'hidden',
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: theme.space[4], borderBottomWidth: theme.borderWidth.thin, borderBottomColor: theme.color.border.subtle }}>
              {REACTION_CHOICES.map((emoji) => (
                <Pressable
                  key={emoji}
                  accessibilityRole="menuitem"
                  accessibilityLabel={`React ${emoji}`}
                  onPress={() => pick('react', emoji)}
                  style={({ pressed }) => ({
                    width: theme.layout.minTouchTarget,
                    height: theme.layout.minTouchTarget,
                    borderRadius: theme.radius.full,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
                  })}
                >
                  <AppText variant="heading">{emoji}</AppText>
                </Pressable>
              ))}
            </View>
            {actions
              .filter((a) => a.key !== 'react')
              .map((action, index, arr) => (
                <Pressable
                  key={action.key}
                  accessibilityRole="menuitem"
                  onPress={() => pick(action.key)}
                  style={({ pressed }) => ({
                    paddingHorizontal: theme.space[5],
                    minHeight: theme.layout.minTouchTarget,
                    justifyContent: 'center',
                    backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
                    borderBottomWidth: index < arr.length - 1 ? theme.borderWidth.thin : 0,
                    borderBottomColor: theme.color.border.subtle,
                  })}
                >
                  <AppText variant={action.destructive ? 'bodyStrong' : 'body'}>{action.label}</AppText>
                </Pressable>
              ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
