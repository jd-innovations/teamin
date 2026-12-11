import React, { useState } from 'react';
import { Modal, Pressable, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { REACTION_CHOICES } from '@/lib/messages';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface ReactionMenuAction {
  key: string;
  label: string;
  destructive?: boolean;
}

export interface ReactionMenuProps {
  visible: boolean;
  /** Where the pressed item sits on screen (measureInWindow), so its copy shows in the same place. */
  anchor: LayoutRectangle | null;
  /** Which side the bar and the actions line up with (right for your own messages). */
  align: 'left' | 'right';
  /** A copy of the pressed item, drawn over the dimmed screen. Not interactive. */
  preview?: React.ReactNode;
  /** Emoji you already reacted with: outlined, and tapping one removes it. */
  selected: string[];
  actions: ReactionMenuAction[];
  onReact: (emoji: string) => void;
  onAction: (key: string) => void;
  onClose: () => void;
}

/**
 * Long-press menu for chat messages and announcements: the screen dims, the pressed item stays where it was, the
 * emoji bar sits above it and the other actions below. Same on iOS and web. No animation on the Modal itself
 * (react-native-web keeps an animated Modal mounted until animationend, which some embedded browsers never fire).
 */
export function ReactionMenu({ visible, anchor, align, preview, selected, actions, onReact, onAction, onClose }: ReactionMenuProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [size, setSize] = useState<{ bar: number; menu: number } | null>(null);

  const gap = theme.space[3];
  const edge = theme.space[4];
  const barHeight = size?.bar ?? 0;
  const menuHeight = size?.menu ?? 0;
  const previewHeight = anchor ? Math.min(anchor.height, windowHeight / 2) : 0;
  const total = barHeight + gap + previewHeight + gap + menuHeight;
  const minTop = insets.top + edge;
  const maxTop = windowHeight - insets.bottom - edge - total;
  // Keep the item where it was when everything fits; otherwise slide the whole column onto the screen.
  const wanted = anchor ? anchor.y - barHeight - gap : minTop;
  const top = Math.max(minTop, Math.min(wanted, maxTop));
  const side = align === 'right' ? 'flex-end' : 'flex-start';

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} onDismiss={() => setSize(null)}>
      <Pressable accessibilityLabel="Close menu" onPress={onClose} style={{ flex: 1, backgroundColor: theme.color.overlay }}>
        <View
          style={{ position: 'absolute', left: edge, right: edge, top, gap, alignItems: side, opacity: size ? 1 : 0 }}
          pointerEvents="box-none"
        >
          <View
            accessibilityRole="menu"
            onLayout={(e) => {
              const bar = e.nativeEvent.layout.height;
              setSize((s) => (s && s.bar === bar ? s : { bar, menu: s?.menu ?? 0 }));
            }}
            style={{
              flexDirection: 'row',
              gap: theme.space[1],
              padding: theme.space[2],
              borderRadius: theme.radius.full,
              backgroundColor: theme.color.surface.elevated,
              borderWidth: theme.borderWidth.thin,
              borderColor: theme.color.border.default,
              maxWidth: '100%',
            }}
          >
            {REACTION_CHOICES.map((emoji) => {
              const on = selected.includes(emoji);
              return (
                <Pressable
                  key={emoji}
                  accessibilityRole="menuitem"
                  accessibilityLabel={on ? `Remove ${emoji}` : `React ${emoji}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => onReact(emoji)}
                  style={({ pressed }) => ({
                    width: theme.layout.minTouchTarget,
                    height: theme.layout.minTouchTarget,
                    borderRadius: theme.radius.full,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: theme.borderWidth.thick,
                    borderColor: on ? theme.color.border.focus : 'transparent',
                    backgroundColor: pressed || on ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
                    transform: [{ scale: pressed ? 1.2 : 1 }],
                  })}
                >
                  <AppText variant="title">{emoji}</AppText>
                </Pressable>
              );
            })}
          </View>

          {preview && anchor ? (
            <View
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              style={{
                width: anchor.width,
                height: previewHeight,
                overflow: 'hidden',
                // The column starts at `edge`; this puts the copy exactly over the original.
                marginLeft: align === 'left' ? Math.max(0, anchor.x - edge) : 0,
                marginRight: align === 'right' ? Math.max(0, windowWidth - anchor.x - anchor.width - edge) : 0,
              }}
            >
              {preview}
            </View>
          ) : null}

          {actions.length > 0 ? (
            <View
              onLayout={(e) => {
                const menu = e.nativeEvent.layout.height;
                setSize((s) => (s && s.menu === menu ? s : { bar: s?.bar ?? 0, menu }));
              }}
              style={{
                minWidth: theme.layout.minTouchTarget * 5,
                maxWidth: '100%',
                backgroundColor: theme.color.surface.elevated,
                borderRadius: theme.radius.lg,
                borderWidth: theme.borderWidth.thin,
                borderColor: theme.color.border.default,
                overflow: 'hidden',
              }}
            >
              {actions.map((action, index) => (
                <Pressable
                  key={action.key}
                  accessibilityRole="menuitem"
                  onPress={() => onAction(action.key)}
                  style={({ pressed }) => ({
                    paddingHorizontal: theme.space[5],
                    minHeight: theme.layout.minTouchTarget,
                    justifyContent: 'center',
                    backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
                    borderBottomWidth: index < actions.length - 1 ? theme.borderWidth.thin : 0,
                    borderBottomColor: theme.color.border.subtle,
                  })}
                >
                  <AppText color={action.destructive ? 'danger' : 'primary'}>{action.label}</AppText>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </Pressable>
    </Modal>
  );
}
