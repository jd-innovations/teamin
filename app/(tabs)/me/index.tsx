import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Link, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { AppearancePicker, AppText, Avatar, Button, Card, Screen, SettingsGroup, SettingsRow, SanctionCard, TextSizePicker, Toggle } from '@/components';
import { imageUploadErrorText } from '@/lib/imageUpload';
import { uploadAvatar } from '@/lib/profile';
import { usePushPreference } from '@/lib/pushPreference';
import { useGroups } from '@/lib/groups';
import { useSession, isStaffRole } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useLiveActivity } from '@/lib/liveActivity';
import { loadEmailEnabled, loadMarketingOptIn, saveEmailEnabled, saveMarketingOptIn } from '@/lib/teamTools';
import { useWallet } from '@/lib/wallet';
import { useTheme } from '@/theme';

const APP_VERSION = Constants.expoConfig?.version ?? '';
// Which over-the-air update is running: "1.0.1 · a1b2c3d4", or "1.0.1 · built in" before the first update
// arrives. Development builds and web have updates off and show the plain version.
const VERSION_LABEL = Platform.OS !== 'web' && Updates.isEnabled ? `${APP_VERSION} · ${Updates.isEmbeddedLaunch || !Updates.updateId ? 'built in' : Updates.updateId.slice(0, 8)}` : APP_VERSION;

/**
 * Profile + settings hub. Consolidates what used to be the standalone
 * Settings screen (still reachable at /settings, which now redirects here)
 * with a profile header and a wallet preview, so there is one home for
 * "everything about me" instead of scattering it across header icons.
 *
 * Deliberately does not include anything like "Organizer Tools" / PayPal /
 * Venmo from the reference screenshot — collecting payment details and
 * linking financial accounts is out of scope for this product (the PRD
 * explicitly excludes in-app purchases and real-money wallet balances) and
 * isn't something this assistant builds regardless of product scope.
 */
export default function MeScreen() {
  const theme = useTheme();
  const { user, signOut } = useSession();
  const { myGroups } = useGroups();
  const { entries: walletEntries } = useWallet();
  const pushPref = usePushPreference();
  const router = useRouter();
  const [emailEnabled, setEmailEnabled] = useState<boolean | null>(null);
  const [offers, setOffers] = useState<boolean | null>(null);
  const live = useLiveActivity();

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    loadEmailEnabled(user.id)
      .then((v) => active && setEmailEnabled(v))
      .catch(() => active && setEmailEnabled(true));
    loadMarketingOptIn(user.id)
      .then((v) => active && setOffers(v))
      .catch(() => active && setOffers(false));
    return () => {
      active = false;
    };
  }, [user.id]);

  function toggleEmail() {
    if (emailEnabled === null) return;
    const next = !emailEnabled;
    haptics.selection();
    setEmailEnabled(next);
    saveEmailEnabled(user.id, next).catch(() => setEmailEnabled(!next));
  }

  function toggleOffers() {
    if (offers === null) return;
    const next = !offers;
    haptics.selection();
    setOffers(next);
    saveMarketingOptIn(user.id, next).catch(() => setOffers(!next));
  }

  return (
    <Screen background="secondary">
      <ProfileHeader />

      {isSupabaseConfigured ? <SanctionCard /> : null}

      <SettingsGroup label="Profile">
        <SettingsRow icon="person-circle-outline" label="View my profile" onPress={() => router.push({ pathname: '/profile/[id]', params: { id: user.id } })} />
        <SettingsRow icon="create-outline" label="Edit profile" onPress={() => router.push('/profile/edit')} showDivider={false} />
      </SettingsGroup>

      <SettingsGroup label="Teams & rewards">
        <SettingsRow icon="people-outline" label="My teams" value={String(myGroups.length)} onPress={() => router.push('/groups')} />
        <SettingsRow icon="pricetags-outline" label="My listings" onPress={() => router.push('/listings/mine')} />
        <SettingsRow icon="heart-outline" label="Saved listings" onPress={() => router.push('/listings/saved')} />
        <SettingsRow icon="search-outline" label="Find people" onPress={() => router.push('/directory')} />
        <SettingsRow icon="id-card-outline" label="Directory profile" onPress={() => router.push('/directory/profile')} />
        <SettingsRow
          icon="wallet-outline"
          label="Wallet"
          value={walletEntries.length === 0 ? undefined : `${walletEntries.length} redeemed`}
          onPress={() => router.push('/wallet')}
          showDivider={false}
        />
      </SettingsGroup>

      <SettingsGroup label="Settings">
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: pushPref.enabled, disabled: !pushPref.isReady }}
          accessibilityLabel="Push notifications"
          onPress={() => {
            haptics.selection();
            pushPref.setEnabled(!pushPref.enabled);
          }}
          disabled={!pushPref.isReady}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], padding: theme.space[5] }}
        >
          <Ionicons name={pushPref.enabled ? 'notifications' : 'notifications-outline'} size={theme.space[6]} color={theme.color.icon.secondary} />
          <View style={{ flex: 1 }}>
            <AppText>Push notifications</AppText>
            <AppText variant="caption" color="secondary">
              {Platform.OS === 'web' ? 'Saved for when notifications reach the web app.' : 'Messages, announcements, new events, group joins and wallet redemptions.'}
            </AppText>
          </View>
          <Toggle on={pushPref.enabled} />
        </Pressable>
        {isSupabaseConfigured ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: emailEnabled === true, disabled: emailEnabled === null }}
            accessibilityLabel="Email updates"
            onPress={toggleEmail}
            disabled={emailEnabled === null}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], padding: theme.space[5] }}
          >
            <Ionicons name={emailEnabled ? 'mail' : 'mail-outline'} size={theme.space[6]} color={theme.color.icon.secondary} />
            <View style={{ flex: 1 }}>
              <AppText>Email updates</AppText>
              <AppText variant="caption" color="secondary">
                Announcements and new events by email, only when push can't reach you.
              </AppText>
            </View>
            <Toggle on={emailEnabled === true} />
          </Pressable>
        ) : null}
        {isSupabaseConfigured ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: offers === true, disabled: offers === null }}
            accessibilityLabel="Offers and news"
            onPress={toggleOffers}
            disabled={offers === null}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], padding: theme.space[5] }}
          >
            <Ionicons name={offers ? 'pricetag' : 'pricetag-outline'} size={theme.space[6]} color={theme.color.icon.secondary} />
            <View style={{ flex: 1 }}>
              <AppText>Offers and news</AppText>
              <AppText variant="caption" color="secondary">
                Occasional deals from partners and TeamIn news, by push or email. Off unless you turn it on.
              </AppText>
            </View>
            <Toggle on={offers === true} />
          </Pressable>
        ) : null}
        {live.supported ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: live.autoEnabled }}
            accessibilityLabel="Next event on Lock Screen"
            onPress={() => {
              haptics.selection();
              live.setAutoEnabled(!live.autoEnabled);
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], padding: theme.space[5] }}
          >
            <Ionicons name="timer-outline" size={theme.space[6]} color={theme.color.icon.secondary} />
            <View style={{ flex: 1 }}>
              <AppText>Next event on Lock Screen</AppText>
              <AppText variant="caption" color="secondary">
                A countdown for events you're going to, from 4 hours before.
              </AppText>
            </View>
            <Toggle on={live.autoEnabled} />
          </Pressable>
        ) : null}
        {isSupabaseConfigured ? <SettingsRow icon="calendar-outline" label="Calendar sync" onPress={() => router.push('/settings/calendar')} /> : null}
        {isSupabaseConfigured && user.email ? <SettingsRow icon="key-outline" label="Password" onPress={() => router.push('/settings/password')} /> : null}
        <AppearancePicker />
        <TextSizePicker />
      </SettingsGroup>

      <SettingsGroup label="About">
        <SettingsRow icon="shield-checkmark-outline" label="Privacy & Safety" onPress={() => router.push('/settings/privacy')} />
        <SettingsRow icon="help-circle-outline" label="Help & Support" onPress={() => router.push('/settings/help')} />
        <SettingsRow icon="information-circle-outline" label="Version" value={VERSION_LABEL} showDivider={false} />
      </SettingsGroup>

      {isStaffRole(user.role) && Platform.OS === 'web' ? (
        <Link href="/admin" asChild>
          <Button label="Open admin dashboard" variant="secondary" style={{ marginBottom: theme.space[7] }} />
        </Link>
      ) : null}

      {isSupabaseConfigured ? <DeleteAccount /> : null}

      {isSupabaseConfigured ? (
        <Button label="Sign out" variant="secondary" onPress={() => void signOut()} style={{ marginTop: theme.space[7] }} />
      ) : (
        <AppText variant="caption" color="tertiary" align="center" style={{ marginTop: theme.space[7] }}>
          Mock session — no backend configured.
        </AppText>
      )}
    </Screen>
  );
}

function ProfileHeader() {
  const theme = useTheme();
  const { user, refreshProfile } = useSession();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pickAndUpload() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [1, 1] });
    if (result.canceled || !result.assets[0]) return;
    setUploading(true);
    setError(null);
    try {
      await uploadAvatar(result.assets[0].uri, user.id);
      await refreshProfile();
    } catch (e) {
      setError(imageUploadErrorText(e));
    } finally {
      setUploading(false);
    }
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], marginBottom: theme.space[7] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change profile photo"
        onPress={isSupabaseConfigured ? () => void pickAndUpload() : undefined}
        disabled={!isSupabaseConfigured || uploading}
      >
        <View style={{ position: 'relative' }}>
          <Avatar name={user.displayName} uri={user.avatarUrl} size="lg" />
          {isSupabaseConfigured ? (
            <View
              style={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                width: theme.space[7],
                height: theme.space[7],
                borderRadius: theme.radius.full,
                backgroundColor: theme.color.surface.inverse,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: theme.borderWidth.thick,
                borderColor: theme.color.background.secondary,
              }}
            >
              {uploading ? (
                <ActivityIndicator size="small" color={theme.color.icon.inverse} />
              ) : (
                <Ionicons name="camera" size={theme.space[4]} color={theme.color.icon.inverse} />
              )}
            </View>
          ) : null}
        </View>
      </Pressable>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <AppText variant="title">
          {user.displayName}
        </AppText>
        <AppText variant="bodySmall" color="secondary" numberOfLines={1}>
          {user.email}
        </AppText>
        {error ? <AppText variant="caption">{error}</AppText> : null}
      </View>
    </View>
  );
}

/** App Store requirement: in-app account deletion with an explicit confirmation step. */
function DeleteAccount() {
  const theme = useTheme();
  const { deleteAccount } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <SectionTitle>Danger zone</SectionTitle>
      <Card style={{ gap: theme.space[3] }}>
        <AppText variant="bodySmall" color="secondary">
          Deleting your account permanently deletes your profile, photos, messages, listings and everything else you added, and removes you from your groups. Groups where you're the only member are deleted; elsewhere another member becomes admin. This can't be undone.
        </AppText>
        {confirming ? (
          <>
            <Button
              label="Yes, delete my account"
              variant="destructive"
              loading={busy}
              onPress={async () => {
                setBusy(true);
                setError(null);
                const result = await deleteAccount();
                if (!result.ok) setError(result.message);
                setBusy(false);
              }}
            />
            <Button label="Keep my account" variant="ghost" onPress={() => setConfirming(false)} disabled={busy} />
          </>
        ) : (
          <Button label="Delete account" variant="ghost" onPress={() => setConfirming(true)} />
        )}
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      </Card>
    </>
  );
}

function SectionTitle({ children, style }: { children: string; style?: { marginTop?: number } }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3], ...style }}>
      {children.toUpperCase()}
    </AppText>
  );
}
