import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

/**
 * Web and other platforms: there is no native splash to hand off from, so this only releases the splash API once the
 * app is ready (a no-op on web) and draws nothing. The iOS version (LaunchReveal.ios.tsx) does the !N zoom.
 */
export function LaunchReveal({ ready }: { ready: boolean }) {
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  return null;
}
