import React from 'react';
import { ActionSheetIOS, Pressable } from 'react-native';

import { haptics } from '@/lib/haptics';
import { REACTION_CHOICES } from '@/lib/messages';
import { useTheme } from '@/theme';

import type { MessageMenuProps } from './MessageMenu';
import { MessageMenuProvider } from './messageMenuContext';

/**
 * iOS: long-press opens the native action sheet (UIAlertController). Same
 * actions as the web menu. Upgrading to a UIMenu-based context menu via a
 * native library is a drop-in swap of this file once the dev client is built.
 */
export function MessageMenu({ actions, onAction, children }: MessageMenuProps) {
  const theme = useTheme();

  function open() {
    haptics.press();
    const reactionLabels = REACTION_CHOICES.map((e) => `React ${e}`);
    const actionItems = actions.filter((a) => a.key !== 'react');
    const options = [...reactionLabels, ...actionItems.map((a) => a.label), 'Cancel'];
    const destructiveIndexes = actionItems.flatMap((a, i) => (a.destructive ? [reactionLabels.length + i] : []));

    ActionSheetIOS.showActionSheetWithOptions(
      {
        options,
        cancelButtonIndex: options.length - 1,
        destructiveButtonIndex: destructiveIndexes.length > 0 ? destructiveIndexes : undefined,
        userInterfaceStyle: theme.scheme,
      },
      (index) => {
        if (index < reactionLabels.length) {
          onAction('react', REACTION_CHOICES[index]);
          return;
        }
        const action = actionItems[index - reactionLabels.length];
        if (action) onAction(action.key);
      },
    );
  }

  return (
    <MessageMenuProvider value={open}>
      <Pressable onLongPress={open} delayLongPress={300} accessibilityHint="Long press for options">
        {children}
      </Pressable>
    </MessageMenuProvider>
  );
}
