import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, ScrollView, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { HeaderHeightContext } from 'expo-router/react-navigation';

import { useTheme } from '@/theme';

export interface ScreenProps {
  children: React.ReactNode;
  /** Wrap content in a ScrollView. Default true; set false for screens that own their own list. */
  scroll?: boolean;
  /** Apply standard horizontal + vertical padding to the content area. Default true. */
  padded?: boolean;
  /**
   * Safe-area edges to respect. Defaults to top only, since tab/nav chrome handles the bottom.
   * The top edge is dropped while a navigation header is showing: the header already clears the
   * status bar, so adding the inset again left an empty band under it on pushed iOS screens.
   */
  edges?: Edge[];
  /**
   * "primary" is the plain canvas; "secondary" is the grouped/inset background used behind cards; "none" is
   * transparent, for a screen drawn over its own backdrop (the sign-in photo).
   */
  background?: 'primary' | 'secondary' | 'none';
  /** Layout-only overrides for the content container. */
  contentStyle?: Omit<ViewStyle, 'backgroundColor' | 'padding' | 'paddingHorizontal' | 'paddingVertical'>;
}

/**
 * Root wrapper for every route. Owns the screen background, safe area, and
 * standard content padding so individual screens never set those themselves.
 * On web the content is capped at a readable max width and centered.
 *
 * Forwards a ref to the underlying ScrollView (when scroll=true) so a screen
 * can call scrollTo — e.g. jumping to a section from an in-page shortcut.
 * Nesting a second ScrollView inside scroll=false instead does not work on
 * web: the inner View's flexGrow (unlike flex) does not clip to the parent's
 * bounded height, so the ScrollView never gets a scrollable box.
 */
export const Screen = React.forwardRef<ScrollView, ScreenProps>(function Screen(
  { children, scroll = true, padded = true, edges = ['top'], background = 'primary', contentStyle },
  ref,
) {
  const theme = useTheme();
  const headerHeight = React.useContext(HeaderHeightContext);
  const safeEdges = headerHeight ? edges.filter((edge) => edge !== 'top') : edges;

  const containerStyle: ViewStyle = {
    flex: 1,
    backgroundColor: background === 'none' ? 'transparent' : theme.color.background[background],
  };

  const innerStyle: ViewStyle = {
    flexGrow: 1,
    width: '100%',
    maxWidth: theme.layout.contentMaxWidth,
    alignSelf: 'center',
    paddingHorizontal: padded ? theme.space[5] : theme.space[0],
    paddingVertical: padded ? theme.space[5] : theme.space[0],
  };

  return (
    <SafeAreaView edges={safeEdges} style={containerStyle}>
      <PageIn>
        {scroll ? (
          <ScrollView
            ref={ref}
            style={{ flex: 1 }}
            // Lets the iOS large title collapse as the content scrolls.
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[innerStyle, contentStyle]}
            keyboardShouldPersistTaps="handled"
            // iOS: inset the content by the keyboard height and scroll the focused field into view,
            // so form fields below the fold are never stuck behind the keyboard.
            automaticallyAdjustKeyboardInsets
            keyboardDismissMode="interactive"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[innerStyle, contentStyle]}>{children}</View>
        )}
      </PageIn>
    </SafeAreaView>
  );
});

/**
 * Web only: a new page fades in while rising a few pixels, so pages don't just swap. iOS already has the native push
 * and modal animations. Skipped when the browser asks for reduced motion.
 */
export function PageIn({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const progress = useRef(new Animated.Value(Platform.OS === 'web' ? 0 : 1)).current;
  // Once in place, drop the transform: a leftover transform would become the containing block for fixed elements.
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let anim: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          setSettled(true);
          return;
        }
        anim = Animated.timing(progress, { toValue: 1, duration: theme.motion.pageIn, easing: Easing.out(Easing.quad), useNativeDriver: false });
        anim.start(() => !cancelled && setSettled(true));
      });
    return () => {
      cancelled = true;
      anim?.stop();
    };
  }, [progress, theme.motion.pageIn]);

  if (Platform.OS !== 'web') return <>{children}</>;
  // The same element before and after settling, so the page underneath never remounts.
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [theme.motion.pageRise, 0] });
  return <Animated.View style={settled ? { flex: 1 } : { flex: 1, opacity: progress, transform: [{ translateY }] }}>{children}</Animated.View>;
}
