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
}

/**
 * Web (and non-iOS) fallback: an embedded OpenStreetMap frame plus a link to
 * open the point in the platform's maps app. iOS uses Location.ios.tsx with
 * native MapKit; the surrounding screen is shared.
 */
export function Location({ name, address, latitude, longitude }: LocationProps) {
  const theme = useTheme();
  const hasCoords = latitude !== null && longitude !== null;

  const mapsUrl = hasCoords
    ? `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`
    : `https://www.openstreetmap.org/search?query=${encodeURIComponent(address || name)}`;

  return (
    <Card padded={false}>
      {hasCoords ? <MapFrame latitude={latitude} longitude={longitude} /> : null}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open ${name} in maps`}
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

function MapFrame({ latitude, longitude }: { latitude: number; longitude: number }) {
  const theme = useTheme();
  const delta = 0.008;
  const bbox = [longitude - delta, latitude - delta, longitude + delta, latitude + delta].join(',');
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${latitude},${longitude}`;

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
