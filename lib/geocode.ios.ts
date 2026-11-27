import * as ExpoLocation from 'expo-location';

import type { PlaceLabel } from './geocode';

export type { PlaceLabel };

/**
 * iOS: city label for the Home weather card from Apple's own geocoder (the same data as Apple
 * Maps), via expo-location. Free, no key. The card only asks after the person allowed location.
 */
export async function reverseGeocode(latitude: number, longitude: number): Promise<PlaceLabel | null> {
  try {
    const first = (await ExpoLocation.reverseGeocodeAsync({ latitude, longitude }))[0];
    const city = first?.city || first?.subregion || first?.district;
    if (!city) return null;
    return { city, region: first.region ?? '' };
  } catch {
    return null;
  }
}

/** Apple's lookup needs no on-screen credit. */
export const GEOCODE_CREDIT: string | null = null;
