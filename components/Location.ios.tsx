import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Pressable, View } from 'react-native';
import MapView, { Circle, Marker, PROVIDER_DEFAULT } from 'react-native-maps';

import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';
import type { LocationProps } from './Location';

/** Radius of the shaded area shown for approximate locations, in metres. */
const APPROXIMATE_RADIUS_M = 1000;

/**
 * iOS: native Apple MapKit via react-native-maps (default provider on iOS is
 * MapKit). Tapping the address opens Apple Maps. Requires the custom dev
 * client; not available in Expo Go. `approximate` shows a shaded area rather
 * than a pin.
 */
export function Location({ name, address, latitude, longitude, approximate = false }: LocationProps) {
  const theme = useTheme();
  const hasCoords = latitude !== null && longitude !== null;

  const mapsUrl = hasCoords
    ? approximate
      ? `maps://?ll=${latitude},${longitude}&z=12`
      : `maps://?ll=${latitude},${longitude}&q=${encodeURIComponent(name)}`
    : `maps://?q=${encodeURIComponent(address || name)}`;
  const delta = approximate ? 0.05 : 0.012;

  return (
    <Card padded={false}>
      {hasCoords ? (
        <MapView
          provider={PROVIDER_DEFAULT}
          style={{ width: '100%', height: theme.space[11] * 3 }}
          // Keyed by position so the preview re-centres after a new lookup in the forms.
          key={`${latitude},${longitude}`}
          initialRegion={{ latitude, longitude, latitudeDelta: delta, longitudeDelta: delta }}
          scrollEnabled={false}
          zoomEnabled={false}
          pitchEnabled={false}
          rotateEnabled={false}
          userInterfaceStyle={theme.scheme}
          accessibilityLabel={`Map of ${name}`}
        >
          {approximate ? (
            <Circle
              center={{ latitude, longitude }}
              radius={APPROXIMATE_RADIUS_M}
              strokeColor={theme.color.icon.primary}
              strokeWidth={theme.borderWidth.thin}
              fillColor={theme.color.overlay}
            />
          ) : (
            <Marker coordinate={{ latitude, longitude }} title={name} pinColor={theme.color.icon.primary} />
          )}
        </MapView>
      ) : null}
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
