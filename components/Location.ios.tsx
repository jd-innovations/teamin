import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Pressable, View } from 'react-native';
import MapView, { Marker, PROVIDER_DEFAULT } from 'react-native-maps';

import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';
import type { LocationProps } from './Location';

/**
 * iOS: native Apple MapKit via react-native-maps (default provider on iOS is
 * MapKit). Tapping the address opens Apple Maps. Requires the custom dev
 * client; not available in Expo Go.
 */
export function Location({ name, address, latitude, longitude }: LocationProps) {
  const theme = useTheme();
  const hasCoords = latitude !== null && longitude !== null;

  const mapsUrl = hasCoords
    ? `maps://?ll=${latitude},${longitude}&q=${encodeURIComponent(name)}`
    : `maps://?q=${encodeURIComponent(address || name)}`;

  return (
    <Card padded={false}>
      {hasCoords ? (
        <MapView
          provider={PROVIDER_DEFAULT}
          style={{ width: '100%', height: theme.space[11] * 3 }}
          initialRegion={{ latitude, longitude, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
          scrollEnabled={false}
          zoomEnabled={false}
          pitchEnabled={false}
          rotateEnabled={false}
          userInterfaceStyle={theme.scheme}
          accessibilityLabel={`Map of ${name}`}
        >
          <Marker coordinate={{ latitude, longitude }} title={name} pinColor={theme.color.icon.primary} />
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
