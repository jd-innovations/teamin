import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { fetchForecast, isForecastAvailable, type Forecast } from '@/lib/weather';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { WEATHER_ICONS } from './Weather';

export interface WeatherBadgeProps {
  latitude: number | null;
  longitude: number | null;
  startsAt: string;
}

/**
 * Compact icon + temperature, for a list row where the full Weather card
 * would be too heavy. Same data source and icon set as Weather.tsx; renders
 * nothing while loading or when there is nothing to show, so a row with no
 * forecast never shows a placeholder.
 */
export function WeatherBadge({ latitude, longitude, startsAt }: WeatherBadgeProps) {
  const theme = useTheme();
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const available = latitude !== null && longitude !== null && isForecastAvailable(startsAt);

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    fetchForecast(latitude, longitude, startsAt)
      .then((f) => {
        if (!cancelled) setForecast(f);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [available, latitude, longitude, startsAt]);

  if (!forecast) return null;

  return (
    <View
      accessibilityLabel={`Forecast: ${forecast.condition}, ${forecast.temperatureF} degrees`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}
    >
      <Ionicons name={WEATHER_ICONS[forecast.icon]} size={theme.space[6]} color={theme.color.icon.secondary} />
      <AppText variant="bodySmall" color="secondary">
        {forecast.temperatureF}°
      </AppText>
    </View>
  );
}
