import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, View, useWindowDimensions } from 'react-native';

import { useTheme } from '@/theme';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  /**
   * Runs once the sheet is fully gone from the screen. Open a system screen (photo picker, camera) from here, never
   * while the sheet is still closing: iOS can't present it over a disappearing sheet, and the app stops responding.
   */
  onClosed?: () => void;
  children: React.ReactNode;
}

// The native driver isn't available on web; there React Native animates on the JS side.
const native = Platform.OS !== 'web';
const ios = Platform.OS === 'ios';

/**
 * Bottom sheet on a dimmed backdrop. The backdrop fades in while the sheet springs up from the bottom, and both
 * reverse on close. Ways to close: the visible button top right (not everyone knows the others), tapping the
 * backdrop, or dragging the sheet down by its handle. With Reduce Motion on, it only fades. Lifts above the iOS
 * keyboard so text fields inside stay visible.
 *
 * The Modal itself never animates (animationType "none"): react-native-web keeps an animated Modal mounted until
 * animationend, which some embedded browsers never fire. The motion here is our own, and the Modal stays mounted
 * until the closing animation ends.
 */
export function Sheet({ visible, onClose, onClosed, children }: SheetProps) {
  const theme = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const backdrop = useRef(new Animated.Value(0)).current;
  const offset = useRef(new Animated.Value(windowHeight)).current;
  const reduceMotion = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  // Each close reports onClosed once: from onDismiss on iOS, or from the fallback timer if onDismiss never arrives.
  const closedPending = useRef(false);
  const reportClosed = () => {
    if (!closedPending.current) return;
    closedPending.current = false;
    onClosedRef.current?.();
  };

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        reduceMotion.current = v;
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      offset.setValue(reduceMotion.current ? 0 : windowHeight);
      backdrop.setValue(0);
      const enter = Animated.parallel([
        Animated.timing(backdrop, { toValue: 1, duration: theme.motion.fade, easing: Easing.out(Easing.quad), useNativeDriver: native }),
        reduceMotion.current
          ? Animated.delay(0)
          : Animated.spring(offset, { toValue: 0, damping: 26, stiffness: 260, mass: 1, overshootClamping: true, useNativeDriver: native }),
      ]);
      enter.start();
      return () => enter.stop();
    }
    if (!mounted) return;
    const exit = Animated.parallel([
      Animated.timing(backdrop, { toValue: 0, duration: theme.motion.sheetOut, easing: Easing.in(Easing.quad), useNativeDriver: native }),
      reduceMotion.current
        ? Animated.delay(0)
        : Animated.timing(offset, { toValue: windowHeight, duration: theme.motion.sheetOut, easing: Easing.in(Easing.cubic), useNativeDriver: native }),
    ]);
    exit.start(({ finished }) => {
      if (!finished) return;
      setMounted(false);
      closedPending.current = true;
      // iOS reports the end through the Modal's onDismiss, after the native screen is really gone.
      if (!ios) reportClosed();
      else setTimeout(reportClosed, theme.motion.dismissFallback);
    });
    return () => exit.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Drag down by the handle: the sheet follows the finger; far enough or a flick closes it, otherwise it springs back.
  const drag = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 2,
      onPanResponderMove: (_e, g) => offset.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > theme.motion.dragToClose || g.vy > 1) onCloseRef.current();
        else Animated.spring(offset, { toValue: 0, damping: 26, stiffness: 300, useNativeDriver: native }).start();
      },
      onPanResponderTerminate: () => Animated.spring(offset, { toValue: 0, useNativeDriver: native }).start(),
    }),
  ).current;

  if (!mounted && !ios) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
      onDismiss={ios ? reportClosed : undefined}
    >
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: theme.color.overlay, opacity: backdrop }}>
          <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1 }} />
        </Animated.View>
        <Animated.View
          style={{
            backgroundColor: theme.color.surface.elevated,
            borderTopLeftRadius: theme.radius.xl,
            borderTopRightRadius: theme.radius.xl,
            padding: theme.space[6],
            // Room for the handle and the close button above the content, so they never cover a heading.
            paddingTop: theme.space[9] + theme.space[3],
            paddingBottom: theme.space[8],
            gap: theme.space[4],
            width: '100%',
            maxWidth: theme.layout.contentMaxWidth,
            alignSelf: 'center',
            opacity: reduceMotion.current ? backdrop : 1,
            transform: [{ translateY: offset }],
          }}
        >
          {/* Drag handle: a wide strip across the top so it's easy to grab; the bar shows it can be pulled. */}
          <View
            {...drag.panHandlers}
            accessible={false}
            style={{ position: 'absolute', top: 0, left: 0, right: theme.layout.minTouchTarget + theme.space[4], height: theme.space[9] + theme.space[3], alignItems: 'center' }}
          >
            <View
              style={{
                marginTop: theme.space[3],
                marginLeft: theme.layout.minTouchTarget + theme.space[4],
                width: theme.space[9],
                height: theme.space[2],
                borderRadius: theme.radius.full,
                backgroundColor: theme.color.border.strong,
              }}
            />
          </View>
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
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
