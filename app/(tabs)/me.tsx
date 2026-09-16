import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Link, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, View } from 'react-native';

import { AppText, Avatar, Button, Card, OptionList, Screen, SettingsRow, Toggle, WalletEntryCard, type Option } from '@/components';
import { uploadAvatar } from '@/lib/profile';
import { usePushPreference } from '@/lib/pushPreference';
import { useGroups } from '@/lib/groups';
import { useSession } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useWallet } from '@/lib/wallet';
import { useFontScale, useTheme, useThemeContext, type FontScalePreference, type ThemePreference } from '@/theme';

const THEME_OPTIONS: Option<ThemePreference>[] = [
  { value: 'system', label: 'System', description: 'Follow the device appearance' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const FONT_OPTIONS: Option<FontScalePreference>[] = [
  { value: 'default', label: 'Default', description: 'Uses your device text size' },
  { value: 'large', label: 'Large' },
  { value: 'extraLarge', label: 'Extra Large' },
];

const WALLET_PREVIEW_COUNT = 3;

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
  const { preference: themePref, setPreference: setThemePref } = useThemeContext();
  const { preference: fontPref, setPreference: setFontPref } = useFontScale();
  const pushPref = usePushPreference();
  const router = useRouter();

  return (
    <Screen background="secondary">
      <ProfileHeader />

      <Card style={{ flexDirection: 'row', marginBottom: theme.space[7] }}>
        <Stat value={myGroups.length} label="Teams" />
        <View style={{ width: theme.borderWidth.thin, backgroundColor: theme.color.border.default }} />
        <Stat value={walletEntries.length} label="Codes redeemed" />
      </Card>

      <WalletPreview entries={walletEntries} />

      <SectionTitle>Appearance</SectionTitle>
      <OptionList options={THEME_OPTIONS} value={themePref} onChange={setThemePref} />

      <SectionTitle style={{ marginTop: theme.space[7] }}>Text size</SectionTitle>
      <OptionList options={FONT_OPTIONS} value={fontPref} onChange={setFontPref} />
      <AppText variant="bodySmall" color="tertiary" style={{ marginTop: theme.space[3], marginBottom: theme.space[7] }}>
        Large and Extra Large scale on top of your device text size.
      </AppText>

      <SectionTitle>Notifications</SectionTitle>
      <Card style={{ marginBottom: theme.space[7] }}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: pushPref.enabled, disabled: !pushPref.isReady }}
          accessibilityLabel="Push notifications"
          onPress={() => pushPref.setEnabled(!pushPref.enabled)}
          disabled={!pushPref.isReady}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}
        >
          <Ionicons name={pushPref.enabled ? 'notifications' : 'notifications-outline'} size={theme.space[7]} color={theme.color.icon.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Push notifications</AppText>
            <AppText variant="bodySmall" color="secondary">
              {Platform.OS === 'web' ? 'Saved for when notifications reach the web app.' : 'New messages, group joins, and wallet redemptions.'}
            </AppText>
          </View>
          <Toggle on={pushPref.enabled} />
        </Pressable>
      </Card>

      <SectionTitle>More</SectionTitle>
      <Card padded={false} style={{ marginBottom: theme.space[7] }}>
        <SettingsRow icon="shield-checkmark-outline" label="Privacy & Safety" onPress={() => router.push('/settings/privacy')} />
        <SettingsRow icon="help-circle-outline" label="Help & Support" onPress={() => router.push('/settings/help')} showDivider={false} />
      </Card>

      {user.role === 'admin' && Platform.OS === 'web' ? (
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
    } catch {
      setError('Could not update your photo. Try again.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <View style={{ alignItems: 'center', marginBottom: theme.space[6] }}>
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
      <AppText variant="title" style={{ marginTop: theme.space[4] }}>
        {user.displayName}
      </AppText>
      <AppText variant="bodySmall" color="secondary">
        {user.email}
      </AppText>
      {error ? (
        <AppText variant="caption" style={{ marginTop: theme.space[2] }}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingVertical: theme.space[2] }}>
      <AppText variant="title">{value}</AppText>
      <AppText variant="bodySmall" color="secondary">
        {label}
      </AppText>
    </View>
  );
}

function WalletPreview({ entries }: { entries: ReturnType<typeof useWallet>['entries'] }) {
  const theme = useTheme();
  const preview = entries.slice(0, WALLET_PREVIEW_COUNT);
  // Wide enough to read comfortably, derived from the space scale rather than a raw pixel guess.
  const cardWidth = theme.space[11] * 4;

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.space[3] }}>
        <AppText variant="heading">Wallet</AppText>
        <Link href="/wallet" asChild>
          <Pressable accessibilityRole="link" hitSlop={theme.space[3]} style={{ minHeight: theme.layout.minTouchTarget, justifyContent: 'center' }}>
            <AppText variant="label">View all</AppText>
          </Pressable>
        </Link>
      </View>
      {preview.length === 0 ? (
        <Card style={{ marginBottom: theme.space[7] }}>
          <AppText color="secondary">No codes redeemed yet. Redeem one from the Wallet screen.</AppText>
        </Card>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.space[3], paddingBottom: theme.space[7] }}>
          {preview.map((entry) => (
            <View key={entry.redemptionId} style={{ width: cardWidth }}>
              <WalletEntryCard entry={entry} />
            </View>
          ))}
        </ScrollView>
      )}
    </>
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
          Deleting your account removes your profile, memberships, responses and wallet. Your messages show as deleted. This cannot be undone.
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
