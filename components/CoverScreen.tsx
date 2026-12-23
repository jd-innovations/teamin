import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme, useThemeContext } from '@/theme';

import { AppText } from './AppText';
import { PageIn } from './Screen';

// The native driver isn't available on web; there React Native animates on the JS side.
const native = Platform.OS !== 'web';

export interface CoverAction {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}

export interface CoverScreenProps {
  /** Shown in the bar once the page's own title has scrolled under it. */
  title: string;
  /** Fills the cover: a photo, or nothing to show just `coverColor`. */
  cover?: React.ReactNode;
  coverColor: string;
  /** Badges and buttons on the cover. They scroll with the page, not with the photo. */
  onCover?: React.ReactNode;
  onBack: () => void;
  action?: CoverAction;
  children: React.ReactNode;
}

/** The cover's full height and the bar's, both including the status bar. Also for scrolling to a section. */
export function useCoverLayout(): { coverHeight: number; barHeight: number } {
  const theme = useTheme();
  const { top } = useSafeAreaInsets();
  return { coverHeight: theme.space[11] * 3 + top, barHeight: theme.layout.minTouchTarget + theme.space[3] * 2 + top };
}

/**
 * A page under a cover photo that reaches the top of the screen. Pulling down stretches the photo; scrolling up moves it
 * at half speed under the page and dims it; past it, a bar with the title fades in. Back and the action never scroll
 * away. With Reduce Motion the photo just scrolls with the page. Use it in place of Screen, with the header hidden.
 */
export const CoverScreen = React.forwardRef<ScrollView, CoverScreenProps>(function CoverScreen(
  { title, cover, coverColor, onCover, onBack, action, children },
  ref,
) {
  const theme = useTheme();
  const { scheme } = useThemeContext();
  const { bottom } = useSafeAreaInsets();
  const { coverHeight, barHeight } = useCoverLayout();
  const focused = useIsFocused();
  const reduceMotion = useReduceMotion();
  const [scrollY] = useState(() => new Animated.Value(0));
  const [barShown, setBarShown] = useState(false);

  const barStart = coverHeight - barHeight - theme.space[9];
  const barEnd = coverHeight - barHeight;

  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: native,
        // Only for the status bar color; the state changes once on the way past, not on every frame.
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => setBarShown(e.nativeEvent.contentOffset.y > (barStart + barEnd) / 2),
      }),
    [scrollY, barStart, barEnd],
  );

  const clamp = { extrapolate: 'clamp' } as const;
  const bar = scrollY.interpolate({ inputRange: [barStart, barEnd], outputRange: [0, 1], ...clamp });
  const onPhoto = scrollY.interpolate({ inputRange: [barStart, barEnd], outputRange: [1, 0], ...clamp });
  const titleIn = scrollY.interpolate({ inputRange: [barEnd + theme.space[7], barEnd + theme.space[10]], outputRange: [0, 1], ...clamp });
  const dim = scrollY.interpolate({ inputRange: [0, coverHeight], outputRange: [0, 1], ...clamp });
  // Pulled down by d: grow to coverHeight + d and move up d / 2, so the bottom edge stays on the page. Scrolled up by d:
  // move down d / 2, so it leaves at half speed.
  const photoMotion: Animated.WithAnimatedValue<ViewStyle>['transform'] = [
    { translateY: scrollY.interpolate({ inputRange: [-coverHeight, 0, coverHeight], outputRange: [-coverHeight / 2, 0, coverHeight / 2] }) },
    { scale: scrollY.interpolate({ inputRange: [-coverHeight, 0], outputRange: [2, 1], extrapolateRight: 'clamp' }) },
  ];
  const scrim = (native ? { experimental_backgroundImage: theme.color.coverScrim } : { backgroundImage: theme.color.coverScrim }) as ViewStyle;
  const column: ViewStyle = { width: '100%', maxWidth: theme.layout.contentMaxWidth, alignSelf: 'center' };

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background.secondary }}>
      {/* Only while this screen is in front: screens opened on top keep the app's own status bar. */}
      {focused ? <StatusBar style={!barShown || scheme === 'dark' ? 'light' : 'dark'} /> : null}
      <PageIn>
        <Animated.ScrollView
          ref={ref}
          style={{ flex: 1 }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[column, { flexGrow: 1 }]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
        >
          <View style={{ height: coverHeight }}>
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: coverColor }, reduceMotion ? null : { transform: photoMotion }]}>
              {cover}
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.overlay, opacity: dim }]} />
              {cover ? <View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: barHeight }, scrim]} /> : null}
            </Animated.View>
            {onCover}
          </View>
          {/* Its own background: the photo slides underneath. */}
          <View style={{ flexGrow: 1, backgroundColor: theme.color.background.secondary, paddingBottom: bottom }}>{children}</View>
        </Animated.ScrollView>

        <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: barHeight, justifyContent: 'flex-end' }}>
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: theme.color.nav.background, borderBottomWidth: theme.borderWidth.hairline, borderBottomColor: theme.color.nav.border, opacity: bar },
            ]}
          />
          <View
            pointerEvents="box-none"
            style={[column, { flexDirection: 'row', alignItems: 'center', gap: theme.space[3], paddingHorizontal: theme.space[4], paddingBottom: theme.space[3] }]}
          >
            <BarButton icon="chevron-back" label="Back" onPress={onBack} bar={bar} onPhoto={onPhoto} />
            {/* The page has the same title, so screen readers skip this one. */}
            <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={{ flex: 1, opacity: titleIn }}>
              <AppText variant="bodyStrong" align="center" numberOfLines={1}>
                {title}
              </AppText>
            </Animated.View>
            {action ? <BarButton {...action} bar={bar} onPhoto={onPhoto} /> : <View style={{ width: theme.layout.minTouchTarget }} />}
          </View>
        </View>
      </PageIn>
    </View>
  );
});

type Fade = Animated.AnimatedInterpolation<number>;

/** White on a dark circle over the photo; a plain icon in the bar. */
function BarButton({ icon, label, onPress, bar, onPhoto }: CoverAction & { bar: Fade; onPhoto: Fade }) {
  const theme = useTheme();
  const center: ViewStyle = { alignItems: 'center', justifyContent: 'center' };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: theme.layout.minTouchTarget, height: theme.layout.minTouchTarget, opacity: pressed ? theme.opacity.pressed : 1 })}
    >
      <Animated.View style={[StyleSheet.absoluteFill, center, { borderRadius: theme.radius.full, backgroundColor: theme.color.overlay, opacity: onPhoto }]}>
        <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.onOverlay} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, center, { opacity: bar }]}>
        <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.primary} />
      </Animated.View>
    </Pressable>
  );
}

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => live && setReduce(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      live = false;
      sub?.remove();
    };
  }, []);
  return reduce;
}
