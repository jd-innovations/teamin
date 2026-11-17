import React, { useState } from 'react';
import { View } from 'react-native';

import { findPlace, type PlaceCoords } from '@/lib/places';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Location } from './Location';

/** Coordinates plus the text they were looked up from, so a later edit of the text can be noticed. */
export interface PickedLocation {
  coords: PlaceCoords;
  query: string;
}

export interface LocationPickerProps {
  /** What to look up: the address or place name the user typed in the form. */
  query: string;
  /** Title shown under the map preview. */
  name: string;
  address?: string;
  value: PickedLocation | null;
  onChange: (value: PickedLocation | null) => void;
  /** Show an area instead of a pin (marketplace listings). */
  approximate?: boolean;
}

/**
 * "Find on map" control for forms: looks the typed text up (Apple's geocoder
 * on iOS, OpenStreetMap on web) and previews the result on the map. Forms
 * call `resolveLocation` on submit so a place still gets coordinates when the
 * user never tapped the button.
 */
export function LocationPicker({ query, name, address = '', value, onChange, approximate = false }: LocationPickerProps) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const trimmed = query.trim();
  const isCurrent = value !== null && value.query === trimmed;

  async function lookUp() {
    setBusy(true);
    setNotFound(false);
    const coords = await findPlace(trimmed);
    setBusy(false);
    if (coords) onChange({ coords, query: trimmed });
    else setNotFound(true);
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      {value ? (
        <Location name={name || trimmed} address={address} latitude={value.coords.latitude} longitude={value.coords.longitude} approximate={approximate} />
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {!isCurrent ? (
          <Button label={value ? 'Update map' : 'Find on map'} variant="secondary" size="sm" onPress={() => void lookUp()} loading={busy} disabled={trimmed.length < 3} />
        ) : null}
        {value ? <Button label="Remove map" variant="ghost" size="sm" onPress={() => onChange(null)} disabled={busy} /> : null}
      </View>
      {notFound ? (
        <AppText variant="caption">Couldn't find that place. Try adding a street, city or ZIP code.</AppText>
      ) : (
        <AppText variant="caption" color="tertiary">
          {approximate ? 'Buyers see the general area, never an exact address.' : 'Adds a map people can open in Apple Maps.'}
        </AppText>
      )}
    </View>
  );
}

/**
 * Coordinates to save with a form: the picked ones when they still match the
 * text, otherwise a fresh lookup (null when nothing is found or the text is empty).
 */
export async function resolveLocation(query: string, picked: PickedLocation | null, removed = false): Promise<PlaceCoords | null> {
  const trimmed = query.trim();
  if (picked && picked.query === trimmed) return picked.coords;
  if (removed || trimmed.length < 3) return null;
  return findPlace(trimmed);
}
