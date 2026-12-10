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

/**
 * Longest side in pixels (a width × height bounding box, proportions kept). Avatars are a square crop.
 *
 * Always send both width and height: with width alone, Supabase keeps the original height and
 * squashes the photo (a 3024×4032 photo came back 600×4032), which then looks zoomed in once a
 * screen crops it to fill a frame.
 */
export const IMAGE_WIDTH = {
  /** Avatars (largest is `space[11]` points). Square crop. */
  avatar: 192,
  /** Marketplace cards (close to full width on a phone), listing thumbnails, the chat listing strip. */
  thumb: 1080,
  /** Full-width photos: listing detail, group cover, chat photos in the conversation. */
  large: 1600,
  /** The full-screen photo viewer, where people pinch to zoom. */
  zoom: 2560,
} as const;

/** Transform options for a size, shared by public URLs and chat photos' signed URLs. */
export function imageTransform(size: ImageSize): { width: number; height: number; resize: 'cover' | 'contain'; quality: number } {
  const side = IMAGE_WIDTH[size];
  return { width: side, height: side, resize: size === 'avatar' ? 'cover' : 'contain', quality: IMAGE_QUALITY };
}

export type ImageSize = keyof typeof IMAGE_WIDTH;

export const IMAGE_QUALITY = 75;

/** Exported for tests; screens use sizedImageUrl. */
export function sizedImageUrlFor(base: string, url: string, size: ImageSize): string {
  const root = base.replace(/\/$/, '');
  const prefix = `${root}/storage/v1/object/public/`;
  if (!root || !url.startsWith(prefix) || url.includes('?') || url.includes('#')) return url;
  const t = imageTransform(size);
  const params = new URLSearchParams({ width: String(t.width), height: String(t.height), resize: t.resize, quality: String(t.quality) });
  return `${root}/storage/v1/render/image/public/${url.slice(prefix.length)}?${params.toString()}`;
}

export function sizedImageUrl(url: string, size: ImageSize): string;
export function sizedImageUrl(url: string | null | undefined, size: ImageSize): string | null | undefined;
export function sizedImageUrl(url: string | null | undefined, size: ImageSize): string | null | undefined {
  if (!url) return url;
  return sizedImageUrlFor(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '', url, size);
}

/**
 * Cache-Control max-age (seconds) for uploaded photos. Every upload is a new file name and files are never
 * overwritten, so a year is safe; it lets the CDN keep resized copies instead of making them again every hour.
 */
export const UPLOAD_CACHE_SECONDS = '31536000';
