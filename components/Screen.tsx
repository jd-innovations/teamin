import React from 'react';
import { ScrollView, View, type ViewStyle } from 'react-native';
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
  /** "primary" is the plain canvas; "secondary" is the grouped/inset background used behind cards. */
  background?: 'primary' | 'secondary';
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
    backgroundColor: theme.color.background[background],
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
    </SafeAreaView>
  );
});
