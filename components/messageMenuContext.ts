import { createContext, useContext } from 'react';

/**
 * Opens the surrounding MessageMenu. A pressable inside a bubble (a chat photo)
 * becomes the touch responder, so the menu's own onLongPress never fires; it
 * calls this from its own onLongPress instead.
 */
const MessageMenuContext = createContext<(() => void) | null>(null);

export const MessageMenuProvider = MessageMenuContext.Provider;

export function useOpenMessageMenu(): (() => void) | null {
  return useContext(MessageMenuContext);
}
