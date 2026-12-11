import { createContext, useContext } from 'react';

export interface MessageMenuControls {
  /** Open the reaction menu (long-press). */
  open: () => void;
  /** Report a tap: a second tap soon after toggles ❤️; otherwise `single` runs once the double-tap window passes. */
  tap: (single?: () => void) => void;
}

/**
 * Lets a pressable inside a bubble (a chat photo) reach the surrounding MessageMenu. It becomes the touch responder,
 * so the menu's own long-press and tap never fire; it calls these instead.
 */
const MessageMenuContext = createContext<MessageMenuControls | null>(null);

export const MessageMenuProvider = MessageMenuContext.Provider;

export function useMessageMenu(): MessageMenuControls | null {
  return useContext(MessageMenuContext);
}
