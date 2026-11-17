import React from 'react';
import { View } from 'react-native';
import MapView, { Circle, Marker, PROVIDER_DEFAULT } from 'react-native-maps';

import type { DirectoryPerson, Origin } from '@/lib/directory';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import type { DirectoryMapProps } from './DirectoryMap';

const AREA_RADIUS_M = 1000;

/**
 * iOS: Apple Maps with each person as a shaded ~1 km area and an initials
 * bubble in its middle (never a pin on an exact spot; the points are already
 * rounded by the database). Tap a bubble to open the profile.
 */
export function DirectoryMap({ people, origin, onOpen }: DirectoryMapProps) {
  const theme = useTheme();
  const placed = people.filter((p): p is DirectoryPerson & { latitude: number; longitude: number } => p.latitude !== null && p.longitude !== null);
  const center: Origin = origin ?? placed[0] ?? { latitude: 39.5, longitude: -98.35 };
  const delta = origin || placed.length > 0 ? 0.35 : 40;

  return (
    <MapView
      provider={PROVIDER_DEFAULT}
      style={{ flex: 1 }}
      initialRegion={{ latitude: center.latitude, longitude: center.longitude, latitudeDelta: delta, longitudeDelta: delta }}
      showsUserLocation={false}
      accessibilityLabel={`Map of ${placed.length} people`}
    >
      {placed.map((p) => (
        <React.Fragment key={p.userId}>
          <Circle
            center={{ latitude: p.latitude, longitude: p.longitude }}
            radius={AREA_RADIUS_M}
            strokeColor={theme.color.border.strong}
            fillColor={theme.color.overlay}
          />
          <Marker
            coordinate={{ latitude: p.latitude, longitude: p.longitude }}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
            onPress={() => onOpen(p)}
            accessibilityLabel={`${p.displayName}, ${p.areaName}`}
          >
            <View
              style={{
                minWidth: theme.space[8],
                height: theme.space[8],
                paddingHorizontal: theme.space[2],
                borderRadius: theme.radius.full,
                backgroundColor: theme.color.surface.inverse,
                borderWidth: theme.borderWidth.thick,
                borderColor: theme.color.background.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText variant="caption" color="inverse">
                {initials(p.displayName)}
              </AppText>
            </View>
          </Marker>
        </React.Fragment>
      ))}
    </MapView>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
