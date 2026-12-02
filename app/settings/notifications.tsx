import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { AppText, Screen, SettingsGroup, Toggle } from '@/components';
import { haptics } from '@/lib/haptics';
import { DEFAULT_PREFS, loadNotificationPrefs, saveNotificationPref, type NotificationPrefKey, type NotificationPrefs } from '@/lib/notificationPrefs';
import { usePushPreference } from '@/lib/pushPreference';
import { useSession } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useTheme } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * Me > Notifications (docs/notifications-design.md): how TeamIn reaches you (push, email when push can't), what it
 * sends (messages, team updates, marketplace), and the separate promotions opt-in. Safety and account notices
 * always come through. Without Supabase (demo builds) the switches show defaults and don't save.
 */
export default function NotificationsScreen() {
  const theme = useTheme();
  const { user } = useSession();
  const pushPref = usePushPreference();
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(isSupabaseConfigured ? null : DEFAULT_PREFS);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    loadNotificationPrefs(user.id)
      .then((p) => active && setPrefs(p))
      .catch(() => active && setPrefs(DEFAULT_PREFS));
    return () => {
      active = false;
    };
  }, [user.id]);

  function toggle(key: NotificationPrefKey) {
    if (!prefs) return;
    const next = !prefs[key];
    haptics.selection();
    setPrefs({ ...prefs, [key]: next });
    saveNotificationPref(user.id, key, next).catch(() => setPrefs((p) => (p ? { ...p, [key]: !next } : p)));
  }

  const ready = prefs !== null;
  const reachable = pushPref.enabled || prefs?.email !== false;

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Notifications' }} />

      <SettingsGroup label="How to reach you">
        <ToggleRow
          icon={pushPref.enabled ? 'notifications' : 'notifications-outline'}
          label="Push notifications"
          caption={Platform.OS === 'web' ? 'On the TeamIn iPhone app. The website saves this for later.' : 'On this iPhone and any other device you sign in on.'}
          on={pushPref.enabled}
          disabled={!pushPref.isReady}
          onPress={() => {
            haptics.selection();
            pushPref.setEnabled(!pushPref.enabled);
          }}
        />
        <ToggleRow
          icon={prefs?.email ? 'mail' : 'mail-outline'}
          label="Email updates"
          caption="If push is off or you only use the website, the same updates come by email. Organizers can also email everyone in a group. Chat messages never come by email."
          on={prefs?.email === true}
          disabled={!ready}
          onPress={() => toggle('email')}
          last
        />
      </SettingsGroup>

      <SettingsGroup label="What to send">
        <ToggleRow
          icon="chatbubbles-outline"
          label="Messages"
          caption="Chats with teammates, coaches, buyers and sellers. Muted chats stay quiet either way."
          on={prefs?.messages === true}
          disabled={!ready}
          onPress={() => toggle('messages')}
        />
        <ToggleRow
          icon="people-outline"
          label="Team updates"
          caption="New, changed and cancelled events, announcements, and new members in groups you run."
          on={prefs?.team === true}
          disabled={!ready}
          onPress={() => toggle('team')}
        />
        <ToggleRow
          icon="storefront-outline"
          label="Marketplace"
          caption="Offers, status changes on items or lessons you asked about, and reminders before your listings expire."
          on={prefs?.marketplace === true}
          disabled={!ready}
          onPress={() => toggle('marketplace')}
          last
        />
      </SettingsGroup>

      <SettingsGroup label="From TeamIn">
        <ToggleRow
          icon={prefs?.offers ? 'pricetag' : 'pricetag-outline'}
          label="Offers and news"
          caption="Occasional deals from partners and TeamIn news, by push or email. Off unless you turn it on."
          on={prefs?.offers === true}
          disabled={!ready}
          onPress={() => toggle('offers')}
          last
        />
      </SettingsGroup>

      <AppText variant="caption" color="secondary" style={{ paddingHorizontal: theme.space[4] }}>
        {reachable
          ? 'Safety and account notices, like a decision on a report you made, always come through.'
          : "Push and email are both off, so TeamIn can't tell you about cancelled events or messages. Safety and account notices still come through when possible."}
      </AppText>
    </Screen>
  );
}

function ToggleRow({
  icon,
  label,
  caption,
  on,
  disabled,
  onPress,
  last,
}: {
  icon: IconName;
  label: string;
  caption: string;
  on: boolean;
  disabled: boolean;
  onPress: () => void;
  last?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={label}
      accessibilityHint={caption}
      onPress={onPress}
      disabled={disabled}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        padding: theme.space[5],
        borderBottomWidth: last ? 0 : theme.borderWidth.thin,
        borderBottomColor: theme.color.border.subtle,
      }}
    >
      <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.secondary} />
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <AppText>{label}</AppText>
        <AppText variant="caption" color="secondary">
          {caption}
        </AppText>
      </View>
      <Toggle on={on} />
    </Pressable>
  );
}
