import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';

import type { DirectoryPerson, Origin } from '@/lib/directory';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface DirectoryMapProps {
  people: DirectoryPerson[];
  /** Where distances are measured from (rounded), used to center the map. */
  origin: Origin | null;
  onOpen: (person: DirectoryPerson) => void;
}

/**
 * Web / default. The embedded web map (an OpenStreetMap iframe) can show one
 * place, not many, and a multi-point map on web needs a MapKit JS key. Until
 * then the map view lives in the iPhone app; web keeps the list, sorted by
 * distance, with each person's area name.
 */
export function DirectoryMap(_props: DirectoryMapProps) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, padding: theme.space[5] }}>
      <Card style={{ alignItems: 'center', gap: theme.space[3] }}>
        <Ionicons name="map-outline" size={theme.space[8]} color={theme.color.icon.secondary} />
        <AppText variant="heading" align="center">
          Map view is in the iPhone app
        </AppText>
        <AppText color="secondary" align="center">
          Switch to List to browse people near you, sorted by distance.
        </AppText>
      </Card>
    </View>
  );
}
