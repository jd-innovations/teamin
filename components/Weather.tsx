import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { fetchForecast, isForecastAvailable, type Forecast } from '@/lib/weather';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface WeatherProps {
  latitude: number | null;
  longitude: number | null;
  startsAt: string;
}

/** Exported so WeatherBadge (the compact list-row variant) can reuse the same icon mapping. */
export const WEATHER_ICONS: Record<Forecast['icon'], React.ComponentProps<typeof Ionicons>['name']> = {
  sunny: 'sunny-outline',
  'partly-sunny': 'partly-sunny-outline',
  cloudy: 'cloudy-outline',
  rainy: 'rainy-outline',
  thunderstorm: 'thunderstorm-outline',
  snow: 'snow-outline',
};

/**
 * Forecast card for the event hour. Shared by iOS and web; the data source
 * (lib/weather.ts) is what changes when the WeatherKit bridge lands on iOS.
 * Renders nothing when there are no coordinates or the event is outside the
 * forecast window, so the screen never shows a broken-looking feature.
 */
export function Weather({ latitude, longitude, startsAt }: WeatherProps) {
  const theme = useTheme();
  const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; forecast: Forecast } | { status: 'error' }>({
    status: 'loading',
  });

  const available = latitude !== null && longitude !== null && isForecastAvailable(startsAt);

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    setState({ status: 'loading' });
    fetchForecast(latitude, longitude, startsAt)
      .then((forecast) => {
        if (cancelled) return;
        setState(forecast ? { status: 'ready', forecast } : { status: 'error' });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [available, latitude, longitude, startsAt]);

  if (!available || state.status === 'error') return null;

  if (state.status === 'loading') {
    return (
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
        <ActivityIndicator color={theme.color.icon.secondary} />
        <AppText variant="bodySmall" color="secondary">
          Checking the forecast
        </AppText>
      </Card>
    );
  }

  const f = state.forecast;
  return (
    <Card
      accessibilityLabel={`Forecast: ${f.condition}, ${f.temperatureF} degrees, ${f.precipitationChance} percent chance of precipitation`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[5] }}
    >
      <Ionicons name={WEATHER_ICONS[f.icon]} size={theme.space[9]} color={theme.color.icon.primary} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[3] }}>
          <AppText variant="heading">{f.temperatureF}°</AppText>
          <AppText color="secondary">{f.condition}</AppText>
        </View>
        <AppText variant="bodySmall" color="secondary">
          {f.precipitationChance}% chance of rain · H {f.highF}° L {f.lowF}°
        </AppText>
      </View>
    </Card>
  );
}
