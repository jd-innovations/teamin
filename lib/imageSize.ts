/**
 * Resized copies of stored photos, through Supabase Storage image transformations (Pro plan).
 *
 * Screens ask for the size they draw instead of downloading the original (often 2–5 MB from an
 * iPhone). Billing counts distinct original images transformed per month, not views; resized copies
 * are cached by Supabase's CDN. Only public URLs of this project's own Storage are rewritten;
 * anything else (local picks, mock data, other hosts) is returned unchanged.
 *
 * Private chat photos use the same widths through signed URLs (`photoUrl` in lib/messages.tsx).
 */

/** Pixel widths: about 3× the largest point size each use is drawn at. */
export const IMAGE_WIDTH = {
  /** Avatars (largest is `space[11]` points). Square crop. */
  avatar: 192,
  /** Marketplace cards, listing thumbnails, the chat listing strip. */
  thumb: 600,
  /** Full-width photos: listing detail, group cover, chat photos (bubble and viewer). */
  large: 1200,
  /** The full-screen photo viewer, where people pinch to zoom. */
  zoom: 2048,
} as const;

export type ImageSize = keyof typeof IMAGE_WIDTH;

export const IMAGE_QUALITY = 75;

/** Exported for tests; screens use sizedImageUrl. */
export function sizedImageUrlFor(base: string, url: string, size: ImageSize): string {
  const root = base.replace(/\/$/, '');
  const prefix = `${root}/storage/v1/object/public/`;
  if (!root || !url.startsWith(prefix) || url.includes('?') || url.includes('#')) return url;
  const width = IMAGE_WIDTH[size];
  const params = new URLSearchParams({ width: String(width), quality: String(IMAGE_QUALITY) });
  if (size === 'avatar') {
    params.set('height', String(width));
    params.set('resize', 'cover');
  }
  return `${root}/storage/v1/render/image/public/${url.slice(prefix.length)}?${params.toString()}`;
}

export function sizedImageUrl(url: string, size: ImageSize): string;
export function sizedImageUrl(url: string | null | undefined, size: ImageSize): string | null | undefined;
export function sizedImageUrl(url: string | null | undefined, size: ImageSize): string | null | undefined {
  if (!url) return url;
  return sizedImageUrlFor(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '', url, size);
}
