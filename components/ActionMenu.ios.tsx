import { useEffect, useRef } from 'react';
import { ActionSheetIOS } from 'react-native';

import { useTheme } from '@/theme';

import type { ActionMenuProps } from './ActionMenu';

/**
 * iOS: the native action sheet (UIAlertController), opened whenever `visible` turns true.
 * Renders nothing itself. Same props and behavior as the web sheet in ActionMenu.tsx.
 */
export function ActionMenu({ visible, title, message, options, onClose }: ActionMenuProps) {
  const theme = useTheme();
  // The sheet is shown once per open; read the latest options and handlers when a choice is made.
  const latest = useRef({ title, message, options, onClose });
  latest.current = { title, message, options, onClose };

  useEffect(() => {
    if (!visible) return;
    const shown = latest.current.options;
    const labels = [...shown.map((o) => o.label), 'Cancel'];
    const destructive = shown.flatMap((o, i) => (o.destructive ? [i] : []));
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: latest.current.title,
        message: latest.current.message,
        options: labels,
        cancelButtonIndex: labels.length - 1,
        destructiveButtonIndex: destructive.length > 0 ? destructive : undefined,
        userInterfaceStyle: theme.scheme,
      },
      (index) => {
        latest.current.onClose();
        shown[index]?.onPress();
      },
    );
    // Only a new open shows the sheet; a re-render while it's up must not stack a second one.
  }, [visible]);

  return null;
}
