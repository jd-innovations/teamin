import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View, type LayoutRectangle } from 'react-native';

import { haptics } from '@/lib/haptics';
import type { Message } from '@/lib/messages';

import { MessageMenuProvider, type MessageMenuControls } from './messageMenuContext';
import { ReactionMenu } from './ReactionMenu';

export interface MessageMenuAction {
  key: 'react' | 'copy' | 'report' | 'block' | 'delete';
  label: string;
  destructive?: boolean;
}

export interface MessageMenuProps {
  message: Message;
  actions: MessageMenuAction[];
  onAction: (key: MessageMenuAction['key'], emoji?: string) => void;
  /** Emoji you already reacted with (outlined in the bar). */
  myReactions?: string[];
  /** Which side the menu lines up with: right for your own messages. */
  align?: 'left' | 'right';
  children: React.ReactElement;
}

/** Two taps closer together than this are a double-tap (❤️). */
const DOUBLE_TAP_MS = 280;
const DOUBLE_TAP_EMOJI = '❤️';

/**
 * Wraps a chat message. Long-press (or right-click on web) opens ReactionMenu with the emoji bar and the other
 * actions; double-tap toggles ❤️. Pressables inside the bubble (a chat photo) take the touch themselves, so they
 * reach these through messageMenuContext.
 */
export function MessageMenu({ actions, onAction, myReactions = [], align = 'left', children }: MessageMenuProps) {
  const ref = useRef<View>(null);
  const [anchor, setAnchor] = useState<LayoutRectangle | null>(null);
  const lastTap = useRef(0);
  const pendingTap = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (pendingTap.current) clearTimeout(pendingTap.current);
  }, []);

  const open = useCallback(() => {
    haptics.press();
    ref.current?.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }));
  }, []);

  const tap = useCallback(
    (single?: () => void) => {
      const now = Date.now();
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0;
        if (pendingTap.current) clearTimeout(pendingTap.current);
        pendingTap.current = null;
        onAction('react', DOUBLE_TAP_EMOJI);
        return;
      }
      lastTap.current = now;
      if (single) {
        if (pendingTap.current) clearTimeout(pendingTap.current);
        pendingTap.current = setTimeout(() => {
          pendingTap.current = null;
          single();
        }, DOUBLE_TAP_MS);
      }
    },
    [onAction],
  );

  const controls = useMemo<MessageMenuControls>(() => ({ open, tap }), [open, tap]);
  const close = () => setAnchor(null);

  const webProps =
    Platform.OS === 'web'
      ? {
          onContextMenu: (e: { preventDefault: () => void }) => {
            e.preventDefault();
            open();
          },
        }
      : {};

  return (
    <>
      <MessageMenuProvider value={controls}>
        <View ref={ref} collapsable={false}>
          <Pressable
            onPress={() => tap()}
            onLongPress={open}
            delayLongPress={300}
            accessibilityHint="Long press for reactions and options. Double tap to like."
            accessibilityActions={[{ name: 'longpress', label: 'Reactions and options' }]}
            onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && open()}
            {...webProps}
          >
            {children}
          </Pressable>
        </View>
      </MessageMenuProvider>
      <ReactionMenu
        visible={anchor !== null}
        anchor={anchor}
        align={align}
        preview={children}
        selected={myReactions}
        actions={actions.filter((a) => a.key !== 'react')}
        onReact={(emoji) => {
          close();
          onAction('react', emoji);
        }}
        onAction={(key) => {
          close();
          onAction(key as MessageMenuAction['key']);
        }}
        onClose={close}
      />
    </>
  );
}
