import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { currentBanner, type Banner } from '@/lib/adminMessages';
import { storage } from '@/lib/storage';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

const DISMISSED_KEY = 'dismissed_banners';

/** The current in-app banner on Home (docs/messages-design.md). Dismissing hides that banner on this device. */
export function HomeBanner() {
  const theme = useTheme();
  const router = useRouter();
  const [banner, setBanner] = useState<Banner | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [b, raw] = await Promise.all([currentBanner().catch(() => null), storage.getItem(DISMISSED_KEY).catch(() => null)]);
      const dismissed: string[] = raw ? (JSON.parse(raw) as string[]) : [];
      if (active) setBanner(b && !dismissed.includes(b.id) ? b : null);
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!banner) return null;

  async function dismiss() {
    const id = banner!.id;
    setBanner(null);
    const raw = await storage.getItem(DISMISSED_KEY).catch(() => null);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    await storage.setItem(DISMISSED_KEY, JSON.stringify([...list.filter((x) => x !== id), id].slice(-20))).catch(() => undefined);
  }

  return (
    <Card padded={false} style={{ marginBottom: theme.space[4] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3], padding: theme.space[4] }}>
        <Ionicons name="megaphone-outline" size={theme.space[5]} color={theme.color.icon.secondary} />
        <Pressable
          accessibilityRole={banner.link ? 'link' : 'text'}
          disabled={!banner.link}
          onPress={() => banner.link && router.push(banner.link as never)}
          style={{ flex: 1 }}
        >
          <AppText>{banner.message}</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={theme.space[2]} onPress={() => void dismiss()}>
          <Ionicons name="close" size={theme.space[5]} color={theme.color.icon.secondary} />
        </Pressable>
      </View>
    </Card>
  );
}
