import { Ionicons } from '@expo/vector-icons';
import { Link, Stack, usePathname } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { AdminMfaGate, AdminSearch, AppText, Card, Screen } from '@/components';
import { mfaState, verifiedFactorId, type MfaState } from '@/lib/adminAuth';
import { isStaffRole, useSession } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useTheme } from '@/theme';

type Href = '/admin' | '/admin/broadcasts' | '/admin/banners' | '/admin/notifications' | '/admin/reports' | '/admin/appeals' | '/admin/filter' | '/admin/directory' | '/admin/users' | '/admin/groups' | '/admin/listings' | '/admin/offers' | '/admin/codes' | '/admin/activity' | '/admin/security';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface NavItem {
  href: Href;
  label: string;
  icon: IconName;
  adminOnly?: boolean;
}

/** Sections from docs/admin-dashboard-plan.md; later phases add pages to them. */
const NAV: { section: string; items: NavItem[] }[] = [
  { section: '', items: [{ href: '/admin', label: 'Home', icon: 'home-outline' }] },
  {
    section: 'Safety',
    items: [
      { href: '/admin/reports', label: 'Report queue', icon: 'flag-outline' },
      { href: '/admin/appeals', label: 'Appeals', icon: 'chatbox-ellipses-outline' },
      { href: '/admin/filter', label: 'Word filter', icon: 'funnel-outline' },
      { href: '/admin/directory', label: 'Directory', icon: 'people-circle-outline' },
    ],
  },
  { section: 'People', items: [{ href: '/admin/users', label: 'Users', icon: 'person-outline' }] },
  {
    section: 'Messages',
    items: [
      { href: '/admin/broadcasts', label: 'Broadcasts', icon: 'paper-plane-outline', adminOnly: true },
      { href: '/admin/banners', label: 'Banners', icon: 'megaphone-outline', adminOnly: true },
      { href: '/admin/notifications', label: 'Notification log', icon: 'notifications-outline', adminOnly: true },
    ],
  },
  {
    section: 'Community',
    items: [
      { href: '/admin/groups', label: 'Groups', icon: 'people-outline' },
      { href: '/admin/listings', label: 'Marketplace', icon: 'pricetag-outline' },
      { href: '/admin/offers', label: 'Offers', icon: 'swap-horizontal-outline' },
      { href: '/admin/codes', label: 'Promo codes', icon: 'ticket-outline', adminOnly: true },
    ],
  },
  {
    section: 'System',
    items: [
      { href: '/admin/security', label: 'Security', icon: 'shield-checkmark-outline' },
      { href: '/admin/activity', label: 'Activity log', icon: 'time-outline', adminOnly: true },
    ],
  },
];

const IDLE_LOCK_MS = 30 * 60_000;

/**
 * Admin dashboard shell (docs/admin-foundation-design.md). Web only, staff only (admins and moderators),
 * behind two-step sign-in, locked again after 30 minutes idle. The database enforces the same rules:
 * this screen only decides what to show.
 */
export default function AdminLayout() {
  const theme = useTheme();
  const { user, signOut } = useSession();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const wide = width >= theme.layout.sidebarBreakpoint;

  const [mfa, setMfa] = useState<MfaState | null>(null);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const lastActive = useRef(Date.now());

  const isStaff = isStaffRole(user.role);
  const isAdmin = user.role === 'admin';
  const blocked =
    Platform.OS !== 'web'
      ? 'The admin dashboard is available on the web app only.'
      : !isStaff
        ? 'You do not have access to the admin dashboard.'
        : !isSupabaseConfigured
          ? 'The admin dashboard needs a Supabase project configured.'
          : null;

  const checkMfa = useCallback(() => {
    mfaState()
      .then((s) => {
        setMfa(s);
        setMfaError(null);
      })
      .catch(() => setMfaError("Couldn't check two-step sign-in. Refresh the page."));
  }, []);

  useEffect(() => {
    if (!blocked) checkMfa();
  }, [blocked, checkMfa]);

  // Idle lock and Ctrl+K (web).
  useEffect(() => {
    if (blocked || typeof window === 'undefined') return;
    const touch = () => {
      lastActive.current = Date.now();
    };
    const onKey = (e: KeyboardEvent) => {
      touch();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', touch);
    window.addEventListener('pointermove', touch);
    const timer = setInterval(() => {
      if (Date.now() - lastActive.current > IDLE_LOCK_MS) setLocked(true);
    }, 60_000);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('pointermove', touch);
      clearInterval(timer);
    };
  }, [blocked]);

  if (blocked) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Admin' }} />
        <Card>
          <AppText variant="heading">Not available</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            {blocked}
          </AppText>
        </Card>
      </Screen>
    );
  }

  if (mfaError || !mfa) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.background.secondary }}>
        <Stack.Screen options={{ title: 'Admin dashboard' }} />
        {mfaError ? <AppText color="secondary">{mfaError}</AppText> : <ActivityIndicator color={theme.color.icon.secondary} />}
      </View>
    );
  }

  if (mfa.kind !== 'ok' || locked) {
    const lockMode = mfa.kind === 'ok' ? null : mfa;
    return (
      <>
        <Stack.Screen options={{ title: 'Admin dashboard' }} />
        <LockedGate
          mode={lockMode}
          reason={locked ? 'The dashboard locked after 30 minutes without activity.' : undefined}
          onDone={() => {
            lastActive.current = Date.now();
            setLocked(false);
            checkMfa();
          }}
          onSignOut={() => void signOut()}
        />
      </>
    );
  }

  const nav = NAV.map((s) => ({ ...s, items: s.items.filter((i) => isAdmin || !i.adminOnly) })).filter((s) => s.items.length > 0);
  const isActive = (href: Href) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href));

  const searchButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Search (Control K)"
      onPress={() => setSearchOpen(true)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[2],
        paddingHorizontal: theme.space[3],
        minHeight: theme.layout.minTouchTarget,
        borderRadius: theme.radius.md,
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.default,
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
      })}
    >
      <Ionicons name="search" size={theme.space[5]} color={theme.color.icon.secondary} />
      <AppText variant="bodySmall" color="secondary" style={{ flex: wide ? 1 : undefined }}>
        Search
      </AppText>
      {wide ? (
        <AppText variant="caption" color="tertiary">
          Ctrl K
        </AppText>
      ) : null}
    </Pressable>
  );

  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: theme.color.background.secondary }}>
      <Stack.Screen options={{ title: 'Admin dashboard' }} />
      <AdminSearch visible={searchOpen} onClose={() => setSearchOpen(false)} />

      {wide ? (
        <ScrollView
          style={{ width: theme.space[11] * 4, flexGrow: 0, borderRightWidth: theme.borderWidth.thin, borderRightColor: theme.color.nav.border, backgroundColor: theme.color.nav.background }}
          contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
        >
          {searchButton}
          {nav.map((s) => (
            <View key={s.section || 'top'} style={{ gap: theme.space[1] }}>
              {s.section ? (
                <AppText variant="caption" color="tertiary" style={{ paddingHorizontal: theme.space[3], marginBottom: theme.space[1] }}>
                  {s.section.toUpperCase()}
                </AppText>
              ) : null}
              {s.items.map((item) => (
                <NavLink key={item.href} item={item} active={isActive(item.href)} />
              ))}
            </View>
          ))}
          <AppText variant="caption" color="tertiary" style={{ paddingHorizontal: theme.space[3] }}>
            {`Signed in as ${isAdmin ? 'admin' : 'moderator'}`}
          </AppText>
        </ScrollView>
      ) : (
        <View style={{ borderBottomWidth: theme.borderWidth.thin, borderBottomColor: theme.color.nav.border, backgroundColor: theme.color.nav.background, paddingTop: theme.space[2], gap: theme.space[2] }}>
          <View style={{ paddingHorizontal: theme.space[4] }}>{searchButton}</View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: theme.space[4], gap: theme.space[2] }}>
            {nav.flatMap((s) => s.items).map((item) => (
              <NavLink key={item.href} item={item} active={isActive(item.href)} compact />
            ))}
          </ScrollView>
        </View>
      )}

      <View style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.color.background.secondary } }} />
      </View>
    </View>
  );
}

function NavLink({ item, active, compact }: { item: NavItem; active: boolean; compact?: boolean }) {
  const theme = useTheme();
  // Link asChild with a plain View child (not a function-style Pressable), per the CLAUDE.md note.
  return (
    <Link href={item.href} accessibilityRole="link" accessibilityState={{ selected: active }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          paddingHorizontal: theme.space[3],
          minHeight: theme.layout.minTouchTarget,
          borderRadius: compact ? 0 : theme.radius.md,
          borderBottomWidth: compact ? theme.borderWidth.thick : 0,
          borderBottomColor: compact && active ? theme.color.nav.itemActive : 'transparent',
          backgroundColor: !compact && active ? theme.color.action.ghost.backgroundPressed : 'transparent',
        }}
      >
        {!compact ? <Ionicons name={item.icon} size={theme.space[5]} color={active ? theme.color.icon.primary : theme.color.icon.secondary} /> : null}
        <AppText variant="label" color={active ? 'primary' : 'secondary'}>
          {item.label}
        </AppText>
      </View>
    </Link>
  );
}

/** Two-step gate; after an idle lock with a verified session, asks for a code against the same factor. */
function LockedGate({
  mode,
  reason,
  onDone,
  onSignOut,
}: {
  mode: Exclude<MfaState, { kind: 'ok' }> | null;
  reason?: string;
  onDone: () => void;
  onSignOut: () => void;
}) {
  const [resolved, setResolved] = useState<Exclude<MfaState, { kind: 'ok' }> | null>(mode);
  useEffect(() => {
    if (mode) {
      setResolved(mode);
      return;
    }
    // Idle lock on an aal2 session: find the verified factor to challenge again.
    void verifiedFactorId()
      .then((id) => setResolved(id ? { kind: 'verify', factorId: id } : { kind: 'enroll' }))
      .catch(() => setResolved({ kind: 'enroll' }));
  }, [mode]);
  if (!resolved) return null;
  return <AdminMfaGate mode={resolved} reason={reason} onDone={onDone} onSignOut={onSignOut} />;
}
