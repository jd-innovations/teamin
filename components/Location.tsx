import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface LocationProps {
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  /**
   * Show a general area instead of an exact pin: wider view, no marker.
   * Used for marketplace listings, whose coordinates are rounded to ~1 km.
   */
  approximate?: boolean;
}

/**
 * Web (and non-iOS) fallback: an embedded OpenStreetMap frame plus a link
 * that opens the place in Apple Maps (maps.apple.com works in any browser and
 * opens the Maps app on Apple devices). iOS uses Location.ios.tsx with native
 * MapKit; the surrounding screen is shared. An embedded Apple map on web
 * would need a MapKit JS key.
 */
export function Location({ name, address, latitude, longitude, approximate = false }: LocationProps) {
  const theme = useTheme();
  const hasCoords = latitude !== null && longitude !== null;

  const mapsUrl = hasCoords
    ? approximate
      ? `https://maps.apple.com/?ll=${latitude},${longitude}&z=12`
      : `https://maps.apple.com/?ll=${latitude},${longitude}&q=${encodeURIComponent(name)}`
    : `https://maps.apple.com/?q=${encodeURIComponent(address || name)}`;

  return (
    <Card padded={false}>
      {hasCoords ? <MapFrame latitude={latitude} longitude={longitude} approximate={approximate} /> : null}
      {hasCoords ? <OsmCredit /> : null}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open ${name} in Apple Maps`}
        onPress={() => void Linking.openURL(mapsUrl)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[4],
          padding: theme.space[5],
          backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
        })}
      >
        <Ionicons name="location-outline" size={theme.space[7]} color={theme.color.icon.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{name}</AppText>
          {address ? (
            <AppText variant="bodySmall" color="secondary">
              {address}
            </AppText>
          ) : null}
        </View>
        <Ionicons name="open-outline" size={theme.space[6]} color={theme.color.icon.secondary} />
      </Pressable>
    </Card>
  );
}

function MapFrame({ latitude, longitude, approximate }: { latitude: number; longitude: number; approximate: boolean }) {
  const theme = useTheme();
  const delta = approximate ? 0.03 : 0.008;
  const bbox = [longitude - delta, latitude - delta, longitude + delta, latitude + delta].join(',');
  const marker = approximate ? '' : `&marker=${latitude},${longitude}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik${marker}`;

  // react-native-web renders unknown DOM props on View via `dataSet`, so the
  // iframe is created with createElement to keep this file free of DOM types
  // on native. Monochrome filter keeps the map inside the palette rule.
  return React.createElement('iframe', {
    src,
    title: 'Map',
    style: {
      width: '100%',
      height: theme.space[11] * 3,
      border: 0,
      display: 'block',
      filter: 'grayscale(1)',
      backgroundColor: theme.color.surface.sunken,
    },
    loading: 'lazy',
    referrerPolicy: 'no-referrer-when-downgrade',
  });
}

/**
 * OpenStreetMap's licence (ODbL) allows commercial use with credit. Covers the map tiles and the
 * Nominatim address lookup (lib/places.ts) whose result this map shows. Web only: iOS uses MapKit.
 */
function OsmCredit() {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Map data from OpenStreetMap contributors. Opens the copyright page"
      onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined)}
      style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[2] }}
    >
      <AppText variant="caption" color="tertiary">
        Map data © OpenStreetMap contributors
      </AppText>
    </Pressable>
  );
}
