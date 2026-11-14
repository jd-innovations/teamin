import * as Location from 'expo-location';

export interface Coords {
  latitude: number;
  longitude: number;
}

/**
 * Foreground location for the home-screen weather card. Returns null on
 * denial or failure so the card can simply not render rather than showing an
 * error — the same fallback shape as lib/weather.ts's forecast lookup.
 */
export async function getCurrentCoords(): Promise<Coords | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const position = await Location.getCurrentPositionAsync({});
    // ~1 km precision: enough for weather and a city label, and it is all the
    // third-party weather/geocode services ever see.
    const round = (n: number) => Math.round(n * 100) / 100;
    return { latitude: round(position.coords.latitude), longitude: round(position.coords.longitude) };
  } catch {
    return null;
  }
}
