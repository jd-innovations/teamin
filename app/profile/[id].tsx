import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { ActionMenu, AppText, Avatar, BlockUserSheet, Button, Card, ReportSheet, Screen, SettingsGroup, SettingsRow } from '@/components';
import { formatPrice, STATUS_LABEL, useListings, type Listing } from '@/lib/listings';
import { useMessages } from '@/lib/messages';
import { loadPublicProfile, type PublicProfile } from '@/lib/profile';
import { useSafety } from '@/lib/safety';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

/**
 * A member's profile: photo, name, city, about, sports, member since, groups you share and what
 * they're selling. Your own profile has Edit; other people's have Message plus Report / Block in
 * the header menu. Blocks and bans are applied by the get_profile RPC (docs/profile-design.md).
 */
export default function ProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { openDirect } = useMessages();
  const { loadBySeller } = useListings();
  const { block, unblock, reportUser } = useSafety();

  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const p = await loadPublicProfile(id, user);
      setProfile(p);
      setListings(p && !p.unavailable && !p.blockedByMe ? await loadBySeller(p.id).catch(() => []) : []);
    } catch {
      setLoadError(true);
      setProfile((prev) => prev ?? null);
    }
  }, [id, user, loadBySeller]);

  // Reload on focus so edits (and blocks made elsewhere) show when coming back.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (profile === undefined) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Profile' }} />
        <ActivityIndicator color={theme.color.icon.secondary} />
      </Screen>
    );
  }

  if (profile === null) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Profile' }} />
        <Card style={{ gap: theme.space[3] }}>
          <AppText variant="heading">{loadError ? 'Could not load this profile' : 'Profile not found'}</AppText>
          {loadError ? <Button label="Try again" variant="secondary" onPress={() => void load()} /> : null}
        </Card>
      </Screen>
    );
  }

  const p = profile;
  const firstName = p.displayName.split(' ')[0];
  const hidden = p.unavailable || p.blockedByMe;

  async function message() {
    setBusy(true);
    setError(null);
    try {
      const conversationId = await openDirect(p.id);
      router.push({ pathname: '/conversations/[id]', params: { id: conversationId } });
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(
        code === '54000'
          ? "You've started a lot of new chats today. Try again tomorrow."
          : code === '42501'
            ? "You can't message this person."
            : 'Could not open a chat. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen background="secondary">
      <Stack.Screen
        options={{
          title: p.isSelf ? 'My profile' : p.displayName,
          headerRight: p.isSelf
            ? () => <HeaderAction icon="create-outline" label="Edit profile" onPress={() => router.push('/profile/edit')} />
            : () => <HeaderAction icon="ellipsis-horizontal" label="Profile options" onPress={() => setMenuOpen(true)} />,
        }}
      />

      <View style={{ alignItems: 'center', gap: theme.space[2], marginBottom: theme.space[6] }}>
        <Avatar name={p.displayName} uri={p.avatarUrl} size="lg" />
        <AppText variant="title" align="center">
          {p.displayName}
        </AppText>
        {!hidden && p.city ? (
          <AppText color="secondary" align="center">
            {p.city}
          </AppText>
        ) : null}
        <AppText variant="caption" color="tertiary" align="center">
          {`Member since ${new Date(p.memberSince).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`}
        </AppText>
      </View>

      {p.unavailable ? (
        <Card style={{ marginBottom: theme.space[6] }}>
          <AppText color="secondary">This profile isn't available.</AppText>
        </Card>
      ) : p.blockedByMe ? (
        <Card style={{ gap: theme.space[3], marginBottom: theme.space[6] }}>
          <AppText color="secondary">{`You blocked ${firstName}. You won't see their messages or listings.`}</AppText>
          <Button
            label="Unblock"
            variant="secondary"
            onPress={async () => {
              await unblock(p.id);
              await load();
            }}
          />
        </Card>
      ) : (
        <>
          {!p.isSelf ? (
            <View style={{ marginBottom: theme.space[6] }}>
              <Button label={`Message ${firstName}`} onPress={() => void message()} loading={busy} />
              {error ? (
                <AppText variant="bodySmall" style={{ marginTop: theme.space[3] }}>
                  {error}
                </AppText>
              ) : null}
            </View>
          ) : null}

          {p.bio ? (
            <SettingsGroup label="About">
              <View style={{ padding: theme.space[5] }}>
                <AppText>{p.bio}</AppText>
              </View>
            </SettingsGroup>
          ) : p.isSelf ? (
            <Card style={{ gap: theme.space[3], marginBottom: theme.space[6] }}>
              <AppText color="secondary">Add a short bio, your city and the sports you play so teammates know who you are.</AppText>
              <Button label="Edit profile" variant="secondary" onPress={() => router.push('/profile/edit')} />
            </Card>
          ) : null}

          {p.sports && p.sports.length > 0 ? (
            <View style={{ marginBottom: theme.space[6], gap: theme.space[3] }}>
              <AppText variant="label" color="secondary">
                SPORTS
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                {p.sports.map((sport) => (
                  <View
                    key={sport}
                    style={{
                      paddingHorizontal: theme.space[4],
                      paddingVertical: theme.space[2],
                      borderRadius: theme.radius.full,
                      backgroundColor: theme.color.surface.card,
                      borderWidth: theme.borderWidth.thin,
                      borderColor: theme.color.border.subtle,
                    }}
                  >
                    <AppText variant="bodySmall">{sport}</AppText>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {p.groupsInCommon.length > 0 ? (
            <SettingsGroup label="Groups in common">
              {p.groupsInCommon.map((g, i) => (
                <SettingsRow
                  key={g.id}
                  icon="people-outline"
                  label={g.name}
                  onPress={() => router.push({ pathname: '/groups/[id]', params: { id: g.id } })}
                  showDivider={i < p.groupsInCommon.length - 1}
                />
              ))}
            </SettingsGroup>
          ) : null}

          {listings.length > 0 ? (
            <SettingsGroup label={p.isSelf ? 'Your listings' : `${firstName}'s listings`}>
              {listings.map((l, i) => (
                <SettingsRow
                  key={l.id}
                  icon="pricetag-outline"
                  label={l.title}
                  value={l.status === 'active' ? formatPrice(l.priceCents) : `${STATUS_LABEL[l.status]} · ${formatPrice(l.priceCents)}`}
                  onPress={() => router.push({ pathname: '/listings/[id]', params: { id: l.id } })}
                  showDivider={i < listings.length - 1}
                />
              ))}
            </SettingsGroup>
          ) : null}
        </>
      )}

      {!p.isSelf ? (
        <>
          <ActionMenu
            visible={menuOpen}
            title={p.displayName}
            onClose={() => setMenuOpen(false)}
            options={[
              { label: `Report ${p.displayName}`, onPress: () => setReporting(true) },
              ...(p.blockedByMe ? [] : [{ label: `Block ${p.displayName}`, destructive: true, onPress: () => setBlocking(true) }]),
            ]}
          />
          <ReportSheet visible={reporting} title={`Report ${p.displayName}`} target="user" onClose={() => setReporting(false)} onSubmit={(input) => reportUser(p.id, input)} />
          <BlockUserSheet
            name={blocking ? p.displayName : null}
            onClose={() => setBlocking(false)}
            onConfirm={async () => {
              await block({ id: p.id, displayName: p.displayName, avatarUrl: p.avatarUrl });
              await load();
            }}
          />
        </>
      ) : null}
    </Screen>
  );
}

function HeaderAction({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={theme.space[3]}
      onPress={onPress}
      style={{ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={icon} size={theme.space[7]} color={theme.color.icon.primary} />
    </Pressable>
  );
}
