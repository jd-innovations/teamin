import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ScrollView, View } from 'react-native';

import { uvLabel, type WeatherReport } from '@/lib/weather';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Sheet } from './Sheet';
import { WEATHER_ICONS } from './Weather';
import { WeatherAttribution } from './WeatherAttribution';

export interface WeatherSheetProps {
  visible: boolean;
  onClose: () => void;
  /** City or place name shown above the temperature. */
  place: string | null;
  report: WeatherReport;
}

const DAYS = 5;
const SHOW_RAIN_FROM = 20; // percent; below this the day row shows no rain chance

/**
 * Expanded weather (from the Home card or an event's forecast): now, four details, and a 5-day
 * outlook with each day's range on a shared scale. Monochrome like the rest of the app.
 */
export function WeatherSheet({ visible, onClose, place, report }: WeatherSheetProps) {
  const theme = useTheme();
  const c = report.current;
  const days = report.daily.slice(0, DAYS);
  const min = Math.min(...days.map((d) => d.lowF));
  const max = Math.max(...days.map((d) => d.highF));
  const span = Math.max(1, max - min);

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView style={{ maxHeight: theme.space[11] * 10 }} contentContainerStyle={{ gap: theme.space[5] }} showsVerticalScrollIndicator={false}>
        {place ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
            <Ionicons name="location-outline" size={theme.space[5]} color={theme.color.icon.secondary} />
            <AppText variant="label" color="secondary">
              {place.toUpperCase()}
            </AppText>
          </View>
        ) : null}

        <View
          accessible
          accessibilityLabel={`${c.temperatureF} degrees, ${c.condition}, feels like ${c.feelsLikeF}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[5] }}
        >
          <Ionicons name={WEATHER_ICONS[c.icon]} size={theme.space[11]} color={theme.color.icon.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="display">{c.temperatureF}°</AppText>
            <AppText variant="bodyStrong">{c.condition}</AppText>
          </View>
          <AppText color="secondary" style={{ alignSelf: 'flex-end' }}>
            Feels {c.feelsLikeF}°
          </AppText>
        </View>

        <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
          <Stat icon="umbrella-outline" value={`${c.precipitationChance}%`} label="Rain" />
          <Stat icon="flag-outline" value={`${c.windDirection} ${Math.round(c.windMph)}`} label="Wind mph" />
          <Stat icon="water-outline" value={`${c.humidity}%`} label="Humidity" />
          <Stat icon="sunny-outline" value={String(c.uvIndex)} label={`UV ${uvLabel(c.uvIndex)}`} />
        </View>

        {days.length > 0 ? (
          <View style={{ gap: theme.space[3] }}>
            <AppText variant="label" color="secondary">
              {`${days.length}-DAY FORECAST`}
            </AppText>
            <View
              style={{
                borderRadius: theme.radius.lg,
                borderWidth: theme.borderWidth.thin,
                borderColor: theme.color.border.default,
                backgroundColor: theme.color.surface.card,
                paddingHorizontal: theme.space[4],
              }}
            >
              {days.map((d, i) => (
                <View
                  key={d.date}
                  accessible
                  accessibilityLabel={`${dayName(d.date, i)}: ${d.condition}, low ${d.lowF}, high ${d.highF}${d.precipitationChance >= SHOW_RAIN_FROM ? `, ${d.precipitationChance} percent chance of rain` : ''}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.space[3],
                    minHeight: theme.layout.minTouchTarget + theme.space[3],
                    borderTopWidth: i === 0 ? 0 : theme.borderWidth.hairline,
                    borderTopColor: theme.color.border.default,
                  }}
                >
                  <AppText variant="bodyStrong" style={{ width: theme.space[11] }} numberOfLines={1}>
                    {dayName(d.date, i)}
                  </AppText>
                  <View style={{ width: theme.space[9], alignItems: 'center' }}>
                    <Ionicons name={WEATHER_ICONS[d.icon]} size={theme.space[6]} color={theme.color.icon.primary} />
                    {d.precipitationChance >= SHOW_RAIN_FROM ? (
                      <AppText variant="caption" color="secondary">
                        {d.precipitationChance}%
                      </AppText>
                    ) : null}
                  </View>
                  <AppText color="tertiary" align="right" style={{ width: theme.space[9] }}>
                    {d.lowF}°
                  </AppText>
                  <View style={{ flex: 1, height: theme.space[2], borderRadius: theme.radius.full, backgroundColor: theme.color.background.tertiary }}>
                    <View
                      style={{
                        position: 'absolute',
                        left: `${((d.lowF - min) / span) * 100}%`,
                        width: `${Math.max(4, ((d.highF - d.lowF) / span) * 100)}%`,
                        top: 0,
                        bottom: 0,
                        borderRadius: theme.radius.full,
                        backgroundColor: theme.color.icon.primary,
                      }}
                    />
                  </View>
                  <AppText variant="bodyStrong" style={{ width: theme.space[9] }}>
                    {d.highF}°
                  </AppText>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <WeatherAttribution align="center" />
      </ScrollView>
    </Sheet>
  );
}

function Stat({ icon, value, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; value: string; label: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{
        flex: 1,
        alignItems: 'center',
        gap: theme.space[1],
        paddingVertical: theme.space[4],
        paddingHorizontal: theme.space[1],
        borderRadius: theme.radius.lg,
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.default,
        backgroundColor: theme.color.surface.card,
      }}
    >
      <Ionicons name={icon} size={theme.space[6]} color={theme.color.icon.secondary} />
      <AppText variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="caption" color="secondary" align="center" numberOfLines={2}>
        {label.toUpperCase()}
      </AppText>
    </View>
  );
}

/** "Today", then short weekday names. `date` is yyyy-mm-dd. */
function dayName(date: string, index: number): string {
  if (index === 0) return 'Today';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' });
}
