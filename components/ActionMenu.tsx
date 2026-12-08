import React from 'react';

import { AppText } from './AppText';
import { Button } from './Button';
import { Sheet } from './Sheet';

export interface ActionMenuOption {
  label: string;
  onPress: () => void;
  /** Red on both platforms (Block, Delete). */
  destructive?: boolean;
}

export interface ActionMenuProps {
  visible: boolean;
  title?: string;
  /** A line under the title (what the action will do). */
  message?: string;
  options: ActionMenuOption[];
  onClose: () => void;
}

/**
 * A list of actions with Cancel. Web/default: a bottom sheet of buttons. iOS
 * (ActionMenu.ios.tsx): the native action sheet. Screens use it the same way on both.
 * Choosing an option closes the menu first, then runs the option.
 */
export function ActionMenu({ visible, title, message, options, onClose }: ActionMenuProps) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      {title ? <AppText variant="heading">{title}</AppText> : null}
      {message ? <AppText color="secondary">{message}</AppText> : null}
      {options.map((option) => (
        <Button
          key={option.label}
          label={option.label}
          variant={option.destructive ? 'destructive' : 'secondary'}
          onPress={() => {
            onClose();
            option.onPress();
          }}
        />
      ))}
      <Button label="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}
