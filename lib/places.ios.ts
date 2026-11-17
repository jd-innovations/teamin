import * as ExpoLocation from 'expo-location';

import type { PlaceCoords } from './places';

export type { PlaceCoords };

/**
 * iOS address lookup through Apple's geocoder (the same data as Apple Maps),
 * via expo-location. No key and no location permission needed on iOS.
 * Returns null when nothing matches or the lookup fails.
 */
export async function findPlace(query: string): Promise<PlaceCoords | null> {
  const q = query.trim();
  if (q.length < 3) return null;
  try {
    const first = (await ExpoLocation.geocodeAsync(q))[0];
    return first ? { latitude: first.latitude, longitude: first.longitude } : null;
  } catch {
    return null;
  }
}
