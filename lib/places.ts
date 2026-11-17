/**
 * Address lookup: turns what someone typed ("Riverside Park, Austin") into
 * coordinates for the map. This file is the web / default implementation,
 * using OpenStreetMap's Nominatim search (no key). iOS uses places.ios.ts,
 * which asks Apple's geocoder instead. Same signature on both.
 *
 * Only the typed text is sent; nothing identifying the user goes with it.
 */

export interface PlaceCoords {
  latitude: number;
  longitude: number;
}

interface NominatimResult {
  lat: string;
  lon: string;
}

/** Returns null when nothing matches or the lookup fails. */
export async function findPlace(query: string): Promise<PlaceCoords | null> {
  const q = query.trim();
  if (q.length < 3) return null;
  try {
    const params = new URLSearchParams({ q, format: 'jsonv2', limit: '1' });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const first = ((await res.json()) as NominatimResult[])[0];
    if (!first) return null;
    const latitude = Number(first.lat);
    const longitude = Number(first.lon);
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
  } catch {
    return null;
  }
}
