import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LaunchReveal } from '@/components/LaunchReveal';

import { inviteCodeFromUrl, savePendingInvite, takePendingInvite } from '@/lib/invite';
import { registerForPush, unregisterPush, urlFromNotification } from '@/lib/push';
import { PushPreferenceProvider, usePushPreference } from '@/lib/pushPreference';
import { NEW_MEMBER_NAME, useSession } from '@/lib/session';
import { useSettingsSync } from '@/lib/settingsSync';

import { ActivityProvider } from '@/lib/activity';
import { EventsProvider, useEvents } from '@/lib/events';
import { haptics } from '@/lib/haptics';
import { answerFromAction, registerAnswerCategory } from '@/lib/notificationActions';
import { GroupsProvider, useGroups } from '@/lib/groups';
import { useLiveActivitySync } from '@/lib/liveActivity';
import { useReminderSync } from '@/lib/reminderSync';
import { ListingsProvider } from '@/lib/listings';
import { MessagesProvider } from '@/lib/messages';
import { SafetyProvider } from '@/lib/safety';
import { SessionProvider } from '@/lib/session';
import { WalletProvider } from '@/lib/wallet';
import { FontScaleProvider, ThemeProvider, useFontScale, useThemeContext } from '@/theme';

// Keep the native splash up until stored preferences are loaded (so the first frame is already in the user's chosen
// theme) and, when signed in, until teams and events have loaded, so Home opens complete. LaunchReveal hides it.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <FontScaleProvider>
          <PushPreferenceProvider>
            <SessionProvider>
              <SafetyProvider>
                <GroupsProvider>
                  <EventsProvider>
                    <MessagesProvider>
                      <ActivityProvider>
                        <ListingsProvider>
                          <WalletProvider>
                            <ThemedNavigator />
                          </WalletProvider>
                        </ListingsProvider>
                      </ActivityProvider>
                    </MessagesProvider>
                  </EventsProvider>
                </GroupsProvider>
              </SafetyProvider>
            </SessionProvider>
          </PushPreferenceProvider>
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
  const { user, isSignedIn, isReady: sessionReady, termsAccepted } = useSession();
  // Signed in and on the current terms (docs/moderation-design.md): only then is the app reachable.
  const canUseApp = isSignedIn && termsAccepted;
  const pushPref = usePushPreference();
  const router = useRouter();
  const pushToken = useRef<string | null>(null);
  const handledActions = useRef(new Set<string>());
  const events = useEvents();
  // Read inside the push listener, which shouldn't re-subscribe whenever the schedule changes.
  const eventsRef = useRef(events);
  eventsRef.current = events;
  const isReady = themeReady && fontReady && sessionReady;

  useSettingsSync();
  useLiveActivitySync();
  useReminderSync();

  // Launch waits for the signed-in person's teams and events (at most motion.launchHold), so Home doesn't fill in
  // piece by piece after the splash goes.
  const groups = useGroups();
  const dataReady = !canUseApp || (groups.loadedUserId === user.id && events.loadedUserId === user.id);
  const [holdOver, setHoldOver] = useState(false);
  useEffect(() => {
    if (!isReady) return;
    const t = setTimeout(() => setHoldOver(true), theme.motion.launchHold);
    return () => clearTimeout(t);
  }, [isReady, theme.motion.launchHold]);
  const launchReady = isReady && (dataReady || holdOver);

  // New accounts without a name from their sign-in provider are "New member" until they pick one;
  // send them to Edit profile once per launch (docs/email-sign-in-design.md).
  const askedForName = useRef(false);
  useEffect(() => {
    if (!isReady || !canUseApp || askedForName.current || user.displayName !== NEW_MEMBER_NAME) return;
    askedForName.current = true;
    const t = setTimeout(() => router.push('/profile/edit'), 300);
    return () => clearTimeout(t);
  }, [isReady, canUseApp, user.displayName, router]);

  // Invite links opened while signed out: the sign-in wall would drop the destination, so keep
  // the code (validated) and open the join screen once sign-in finishes.
  const incomingUrl = Linking.useURL();
  useEffect(() => {
    if (!sessionReady || isSignedIn) return;
    const code = inviteCodeFromUrl(incomingUrl);
    if (code) void savePendingInvite(code);
  }, [incomingUrl, sessionReady, isSignedIn]);
  useEffect(() => {
    if (!isReady || !canUseApp) return;
    void takePendingInvite().then((code) => {
      if (code) setTimeout(() => router.push({ pathname: '/groups/join', params: { code } }), 300);
    });
  }, [isReady, canUseApp, router]);

  // Push (iOS): register or unregister the device per the user's preference,
  // and route notification taps. No-op on web.
  useEffect(() => {
    if (Platform.OS === 'web' || !isSignedIn || !user.id || !pushPref.isReady) return;

    if (pushPref.enabled) {
      void registerForPush().then((token) => {
        pushToken.current = token;
      });
    } else if (pushToken.current) {
      void unregisterPush(pushToken.current);
      pushToken.current = null;
    }

    void registerAnswerCategory();

    const open = (response: Notifications.NotificationResponse) => {
      const url = urlFromNotification(response);
      // Going / Can't go buttons on event pushes (Batch E): save the answer, then show the event. Each response is
      // handled once, since the last response is read again whenever this effect re-runs.
      const answer = answerFromAction(response.actionIdentifier, url);
      if (answer) {
        const key = `${response.notification.request.identifier}:${response.actionIdentifier}`;
        if (!handledActions.current.has(key)) {
          handledActions.current.add(key);
          const { getEvent, respond } = eventsRef.current;
          const mine = getEvent(answer.eventId)?.myResponse;
          void respond({ eventId: answer.eventId, response: answer.response, guestCount: answer.response === 'yes' ? (mine?.guestCount ?? 0) : 0, notes: mine?.notes ?? '' })
            .then(() => haptics.success())
            .catch(() => haptics.error());
        }
      }
      if (url) router.push(url as never);
    };
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) open(response);
    });
    return () => sub.remove();
  }, [user.id, isSignedIn, pushPref.enabled, pushPref.isReady, router]);

  if (!isReady) return null;

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.color.nav.background },
          headerTintColor: theme.color.text.primary,
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: theme.color.background.primary },
        }}
      >
        {/* Sign-in wall: signed-out sessions can only reach sign-in; signed-in ones never see it. */}
        <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
        {/* Terms wall: signed in but not on the current terms version. */}
        <Stack.Protected guard={isSignedIn && !termsAccepted}>
          <Stack.Screen name="accept-terms" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={canUseApp}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="messages" options={{ title: 'Messages' }} />
          <Stack.Screen name="activity" options={{ title: 'Activity' }} />
          <Stack.Screen name="directory/index" options={{ title: 'Find people' }} />
          <Stack.Screen name="directory/[id]" options={{ title: 'Profile' }} />
          <Stack.Screen name="directory/profile" options={{ title: 'Directory profile' }} />
          <Stack.Screen name="profile/[id]" options={{ title: 'Profile' }} />
          <Stack.Screen name="profile/edit" options={{ title: 'Edit profile' }} />
          <Stack.Screen name="wallet" options={{ title: 'Wallet' }} />
          <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
          <Stack.Screen name="settings/privacy" options={{ title: 'Privacy & Safety' }} />
          <Stack.Screen name="settings/help" options={{ title: 'Help & Support' }} />
          <Stack.Screen name="settings/calendar" options={{ title: 'Calendar sync' }} />
          <Stack.Screen name="settings/password" options={{ title: 'Password' }} />
          <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
          <Stack.Screen name="groups/[id]" options={{ title: 'Group' }} />
          <Stack.Screen name="groups/create" options={{ title: 'New group', presentation: 'modal' }} />
          <Stack.Screen name="groups/join" options={{ title: 'Join a group', presentation: 'modal' }} />
          <Stack.Screen name="events/[id]" options={{ title: 'Event' }} />
          <Stack.Screen name="events/create" options={{ title: 'New event', presentation: 'modal' }} />
          <Stack.Screen name="events/edit/[id]" options={{ title: 'Edit event', presentation: 'modal' }} />
          <Stack.Screen name="conversations/[id]" options={{ title: 'Conversation' }} />
          <Stack.Screen name="listings/[id]" options={{ title: 'Listing' }} />
          <Stack.Screen name="listings/mine" options={{ title: 'My listings' }} />
          <Stack.Screen name="listings/saved" options={{ title: 'Saved' }} />
          <Stack.Screen name="listings/edit/[id]" options={{ title: 'Edit listing' }} />
          <Stack.Screen name="listings/create" options={{ title: 'New listing', presentation: 'modal' }} />
          <Stack.Screen name="admin" options={{ title: 'Admin dashboard' }} />
        </Stack.Protected>
        {/* Readable by anyone, signed in or out: also the public page jointeamin.com/terms. Declared last so
            it is never the screen a wall falls back to when the app opens. */}
        <Stack.Screen name="terms" options={{ title: 'Terms & Guidelines' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy Policy' }} />
        <Stack.Screen name="support" options={{ title: 'Support' }} />
      </Stack>
      <LaunchReveal ready={launchReady} />
    </>
  );
}
