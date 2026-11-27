import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { fetchWeather, forecastAt, isForecastAvailable, type Forecast, type WeatherIcon, type WeatherReport } from '@/lib/weather';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';
import { WeatherAttribution } from './WeatherAttribution';
import { WeatherSheet } from './WeatherSheet';

export interface WeatherProps {
  latitude: number | null;
  longitude: number | null;
  startsAt: string;
  /** Place name for the expanded sheet's heading. */
  place?: string;
}

/** Exported so WeatherBadge (the compact list-row variant) can reuse the same icon mapping. */
export const WEATHER_ICONS: Record<WeatherIcon, React.ComponentProps<typeof Ionicons>['name']> = {
  sunny: 'sunny-outline',
  'partly-sunny': 'partly-sunny-outline',
  cloudy: 'cloudy-outline',
  rainy: 'rainy-outline',
  thunderstorm: 'thunderstorm-outline',
  snow: 'snow-outline',
};

/**
 * Forecast card for the event hour (Apple WeatherKit via lib/weather.ts). Tap for the full sheet.
 * Renders nothing when there are no coordinates or the event is outside the
 * forecast window, so the screen never shows a broken-looking feature.
 */
export function Weather({ latitude, longitude, startsAt, place }: WeatherProps) {
  const theme = useTheme();
  const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; forecast: Forecast; report: WeatherReport } | { status: 'error' }>({
    status: 'loading',
  });
  const [open, setOpen] = useState(false);

  const available = latitude !== null && longitude !== null && isForecastAvailable(startsAt);

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    setState({ status: 'loading' });
    fetchWeather(latitude, longitude)
      .then((data) => {
        if (cancelled) return;
        const forecast = data ? forecastAt(data.report, startsAt) : null;
        setState(data && forecast ? { status: 'ready', forecast, report: data.report } : { status: 'error' });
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
    <View style={{ gap: theme.space[2] }}>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityHint="Shows details and the 5-day forecast"
        accessibilityLabel={`Forecast: ${f.condition}, ${f.temperatureF} degrees, ${f.precipitationChance} percent chance of precipitation`}
        style={({ pressed }) => ({ opacity: pressed ? theme.opacity.disabled : 1 })}
      >
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[5] }}>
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
          <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
        </Card>
      </Pressable>
      <WeatherAttribution align="flex-end" />
      <WeatherSheet visible={open} onClose={() => setOpen(false)} place={place ?? null} report={state.report} />
    </View>
  );
}
