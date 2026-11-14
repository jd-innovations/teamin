/**
 * Reverse geocoding for the home-screen weather card's city label. Uses
 * BigDataCloud's free client-side endpoint (no key, CORS-enabled) since
 * expo-location's native reverseGeocodeAsync has no web implementation and
 * this app runs on both surfaces.
 */

export interface PlaceLabel {
  city: string;
  /** State/province abbreviation when available, else the full region name. */
  region: string;
}

interface ReverseGeocodeResponse {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  principalSubdivisionCode?: string;
}

export async function reverseGeocode(latitude: number, longitude: number): Promise<PlaceLabel | null> {
  const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), localityLanguage: 'en' });

  const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params.toString()}`);
  if (!res.ok) return null;

  const json = (await res.json()) as ReverseGeocodeResponse;
  const city = json.city || json.locality;
  if (!city) return null;

  const region = json.principalSubdivisionCode?.split('-')[1] ?? json.principalSubdivision ?? '';
  return { city, region };
}
