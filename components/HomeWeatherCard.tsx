import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { GEOCODE_CREDIT, reverseGeocode } from '@/lib/geocode';
import { getCurrentCoords } from '@/lib/location';
import { currentFrom, fetchWeather, type CurrentConditions, type WeatherReport } from '@/lib/weather';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';
import { WEATHER_ICONS } from './Weather';
import { WeatherAttribution } from './WeatherAttribution';
import { WeatherSheet } from './WeatherSheet';

type State =
  | { status: 'loading' }
  | { status: 'ready'; conditions: CurrentConditions; report: WeatherReport; place: string | null }
  | { status: 'unavailable' };

/**
 * Home-screen "right now, wherever you are" weather card: device location →
 * current conditions + a reverse-geocoded city label. Distinct from
 * Weather.tsx, which forecasts a specific event's date/time/location.
 * Renders nothing on denial or failure, same fallback as Weather.tsx.
 */
export function HomeWeatherCard() {
  const theme = useTheme();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const coords = await getCurrentCoords();
      if (!coords) {
        if (!cancelled) setState({ status: 'unavailable' });
        return;
      }
      const [data, place] = await Promise.all([
        fetchWeather(coords.latitude, coords.longitude),
        reverseGeocode(coords.latitude, coords.longitude).catch(() => null),
      ]);
      if (cancelled) return;
      if (!data) {
        setState({ status: 'unavailable' });
        return;
      }
      setState({ status: 'ready', conditions: currentFrom(data.report), report: data.report, place: place ? `${place.city}${place.region ? `, ${place.region}` : ''}` : null });
    })().catch(() => {
      if (!cancelled) setState({ status: 'unavailable' });
    });

    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'unavailable') return null;

  if (state.status === 'loading') {
    return (
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
        <ActivityIndicator color={theme.color.icon.secondary} />
        <AppText variant="bodySmall" color="secondary">
          Checking the weather
        </AppText>
      </Card>
    );
  }

  const { conditions: c, place, report } = state;

  return (
    <View style={{ gap: theme.space[2] }}>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityHint="Shows details and the 5-day forecast"
        accessibilityLabel={`${c.condition}, ${c.temperatureF} degrees, feels like ${c.feelsLikeF}${place ? `, ${place}` : ''}`}
        style={({ pressed }) => ({ opacity: pressed ? theme.opacity.disabled : 1 })}
      >
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[5] }}>
      <Ionicons name={WEATHER_ICONS[c.icon]} size={theme.space[11]} color={theme.color.icon.primary} />
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[3] }}>
          <AppText variant="display">{c.temperatureF}°</AppText>
        </View>
        <AppText variant="bodySmall" color="secondary">
          {c.condition} · Feels {c.feelsLikeF}°
        </AppText>
      </View>
      <View style={{ alignItems: 'flex-end', gap: theme.space[2] }}>
        {place ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
            <Ionicons name="location-outline" size={theme.space[4]} color={theme.color.icon.secondary} />
            <AppText variant="bodySmall" color="secondary">
              {place}
            </AppText>
          </View>
        ) : null}
        <AppText variant="caption" color="tertiary">
          H:{c.highF}° L:{c.lowF}°
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
          <Ionicons name="water-outline" size={theme.space[4]} color={theme.color.icon.secondary} />
          <AppText variant="caption" color="tertiary">
            {c.precipitationChance}%
          </AppText>
        </View>
      </View>
        </Card>
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: theme.space[3] }}>
        {place && GEOCODE_CREDIT ? (
          <AppText variant="caption" color="tertiary">
            {`City ${GEOCODE_CREDIT}`}
          </AppText>
        ) : null}
        <WeatherAttribution />
      </View>
      <WeatherSheet visible={open} onClose={() => setOpen(false)} place={place} report={report} />
    </View>
  );
}
