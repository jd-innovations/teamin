import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { registerForPush, urlFromNotification } from '@/lib/push';
import { useSession } from '@/lib/session';
import { useSettingsSync } from '@/lib/settingsSync';

import { EventsProvider } from '@/lib/events';
import { GroupsProvider } from '@/lib/groups';
import { ListingsProvider } from '@/lib/listings';
import { MessagesProvider } from '@/lib/messages';
import { SessionProvider } from '@/lib/session';
import { WalletProvider } from '@/lib/wallet';
import { FontScaleProvider, ThemeProvider, useFontScale, useThemeContext } from '@/theme';

// Keep the native splash up until stored preferences are loaded, so the first
// frame is already in the user's chosen theme.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <FontScaleProvider>
          <SessionProvider>
            <GroupsProvider>
              <EventsProvider>
                <MessagesProvider>
                  <ListingsProvider>
                    <WalletProvider>
                      <ThemedNavigator />
                    </WalletProvider>
                  </ListingsProvider>
                </MessagesProvider>
              </EventsProvider>
            </GroupsProvider>
          </SessionProvider>
        </FontScaleProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/**
 * Root stack: the tab shell plus the two utility screens reachable from every
 * tab's header (Wallet, Settings). Sits inside the providers so it can push
 * token colors into the navigator chrome.
 */
function ThemedNavigator() {
  const { theme, scheme, isReady: themeReady } = useThemeContext();
  const { isReady: fontReady } = useFontScale();
  const { user, isSignedIn, isReady: sessionReady } = useSession();
  const router = useRouter();
  const isReady = themeReady && fontReady && sessionReady;

  useSettingsSync();

  useEffect(() => {
    if (isReady) void SplashScreen.hideAsync();
  }, [isReady]);

  // Push (iOS): register the device and route notification taps. No-op on web.
  useEffect(() => {
    if (Platform.OS === 'web' || !isSignedIn || !user.id) return;
    void registerForPush(user.id);
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const url = urlFromNotification(response);
      if (url) router.push(url as never);
    });
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      const url = response ? urlFromNotification(response) : null;
      if (url) router.push(url as never);
    });
    return () => sub.remove();
  }, [user.id, isSignedIn, router]);

  if (!isReady) return null;

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.color.nav.background },
          headerTintColor: theme.color.text.primary,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.color.background.primary },
        }}
      >
        {/* Sign-in wall: signed-out sessions can only reach sign-in; signed-in ones never see it. */}
        <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={isSignedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="wallet" options={{ title: 'Wallet' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="groups/[id]" options={{ title: 'Group' }} />
          <Stack.Screen name="groups/create" options={{ title: 'New group', presentation: 'modal' }} />
          <Stack.Screen name="groups/join" options={{ title: 'Join a group', presentation: 'modal' }} />
          <Stack.Screen name="events/[id]" options={{ title: 'Event' }} />
          <Stack.Screen name="events/create" options={{ title: 'New event', presentation: 'modal' }} />
          <Stack.Screen name="conversations/[id]" options={{ title: 'Conversation' }} />
          <Stack.Screen name="listings/[id]" options={{ title: 'Listing' }} />
          <Stack.Screen name="listings/create" options={{ title: 'New listing', presentation: 'modal' }} />
          <Stack.Screen name="admin" options={{ title: 'Admin dashboard' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
