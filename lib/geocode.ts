/**
 * City label for the Home weather card. Web / default: OpenStreetMap's Nominatim reverse lookup
 * (commercial use allowed with credit, which the card shows: GEOCODE_CREDIT). iOS uses Apple's
 * geocoder instead (geocode.ios.ts). Usage policy: one request per card load, city level only.
 */

export interface PlaceLabel {
  city: string;
  /** State/province abbreviation when available, else the full region name. */
  region: string;
}

interface NominatimReverse {
  address?: { city?: string; town?: string; village?: string; municipality?: string; county?: string; state?: string; 'ISO3166-2-lvl4'?: string };
}

export const GEOCODE_CREDIT: string | null = '© OpenStreetMap contributors';

export async function reverseGeocode(latitude: number, longitude: number): Promise<PlaceLabel | null> {
  const params = new URLSearchParams({
    lat: String(Math.round(latitude * 100) / 100),
    lon: String(Math.round(longitude * 100) / 100),
    format: 'jsonv2',
    zoom: '10',
    'accept-language': 'en',
  });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const a = ((await res.json()) as NominatimReverse).address ?? {};
    const city = a.city || a.town || a.village || a.municipality || a.county;
    if (!city) return null;
    const region = a['ISO3166-2-lvl4']?.split('-')[1] ?? a.state ?? '';
    return { city, region };
  } catch {
    return null;
  }
}
