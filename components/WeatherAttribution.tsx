import React, { useEffect, useState } from 'react';
import { Image, Linking, Pressable, View } from 'react-native';

import { getWeatherAttribution, subscribeWeatherAttribution, type WeatherAttribution as Attribution } from '@/lib/weather';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

/**
 * Apple requires the Apple Weather mark and a link to its legal page wherever WeatherKit data is
 * shown. Renders nothing until weather has loaded at least once (no data, nothing to credit).
 */
export function WeatherAttribution({ align = 'flex-start' }: { align?: 'flex-start' | 'center' | 'flex-end' }) {
  const theme = useTheme();
  const [a, setA] = useState<Attribution | null>(getWeatherAttribution());
  useEffect(() => subscribeWeatherAttribution(setA), []);
  if (!a) return null;

  const logo = theme.scheme === 'dark' ? a.logoDark : a.logoLight;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3], alignSelf: align }}>
      {logo ? (
        <Image
          source={{ uri: logo }}
          accessibilityLabel={a.serviceName}
          resizeMode="contain"
          style={{ height: theme.space[4], width: theme.space[11] + theme.space[5] }}
        />
      ) : (
        <AppText variant="caption" color="tertiary">
          {a.serviceName}
        </AppText>
      )}
      <Pressable accessibilityRole="link" hitSlop={theme.space[3]} onPress={() => void Linking.openURL(a.legalUrl).catch(() => undefined)}>
        <AppText variant="caption" color="tertiary" style={{ textDecorationLine: 'underline' }}>
          Legal
        </AppText>
      </Pressable>
    </View>
  );
}
