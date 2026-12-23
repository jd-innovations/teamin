import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, useColorScheme } from 'react-native';

import { darkTheme, lightTheme, useTheme } from '@/theme';

const MARK = {
  light: require('@/assets/splash-icon.png'),
  dark: require('@/assets/splash-icon-dark.png'),
};

/**
 * The launch hand-off. An exact copy of the native splash (same background, same !N mark, same size and place) sits
 * on top of the app. Once `ready`, the native splash is hidden underneath an identical picture, so the swap is
 * invisible; then the mark squeezes, zooms through and fades while the background dissolves onto the app.
 * With Reduce Motion on, it is a plain fade. The copy follows the phone's appearance, as the native splash does.
 */
export function LaunchReveal({ ready }: { ready: boolean }) {
  const theme = useTheme();
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const background = (system === 'dark' ? darkTheme : lightTheme).color.launch;
  const [markLoaded, setMarkLoaded] = useState(false);
  const [done, setDone] = useState(false);
  const started = useRef(false);
  const scale = useRef(new Animated.Value(1)).current;
  const markOpacity = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  // If the mark image never reports loading, don't keep the app hidden behind it.
  useEffect(() => {
    if (!ready || markLoaded) return;
    const t = setTimeout(() => setMarkLoaded(true), theme.motion.dismissFallback);
    return () => clearTimeout(t);
  }, [ready, markLoaded, theme.motion.dismissFallback]);

  useEffect(() => {
    if (!ready || !markLoaded || started.current) return;
    started.current = true;
    const m = theme.motion;
    void (async () => {
      try {
        SplashScreen.setOptions({ fade: false });
      } catch {
        // Older native module: hiding without options is the same cut.
      }
      await SplashScreen.hideAsync().catch(() => undefined);
      const reduce = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      const finish = () => setDone(true);
      if (reduce) {
        Animated.timing(opacity, { toValue: 0, duration: m.launchFade, useNativeDriver: true }).start(finish);
        return;
      }
      Animated.parallel([
        Animated.sequence([
          Animated.timing(scale, {
            toValue: m.launchSqueezeScale,
            duration: m.launchSqueeze,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.parallel([
            Animated.timing(scale, {
              toValue: m.launchZoomScale,
              duration: m.launchZoom,
              easing: Easing.in(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(markOpacity, {
              toValue: 0,
              duration: m.launchZoom,
              easing: Easing.in(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
        ]),
        Animated.timing(opacity, {
          toValue: 0,
          delay: m.launchSqueeze + m.launchFadeDelay,
          duration: m.launchFade,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(finish);
    })();
  }, [ready, markLoaded, theme.motion, scale, markOpacity, opacity]);

  if (done) return null;

  const size = theme.layout.splashMark;
  return (
    <Animated.View
      pointerEvents={ready && markLoaded ? 'none' : 'auto'}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: background, opacity }]}
    >
      <Animated.View style={{ opacity: markOpacity, transform: [{ scale }] }}>
        <Image
          source={MARK[system]}
          style={{ width: size, height: size }}
          resizeMode="contain"
          fadeDuration={0}
          onLoad={() => setMarkLoaded(true)}
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
