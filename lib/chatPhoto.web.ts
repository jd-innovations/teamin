import type { PreparedPhoto } from './chatPhoto';

const MAX_SIDE = 2048;

/**
 * Web: draw the picked file onto a canvas and export a fresh JPEG. This drops
 * EXIF (including GPS location) and any non-image payload, and caps the
 * longest side at 2048 px.
 */
export async function preparePhoto(uri: string): Promise<PreparedPhoto> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not read that image.'));
    el.src = uri;
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not read that image.');
  ctx.drawImage(img, 0, 0, width, height);
  const body = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that image.'))), 'image/jpeg', 0.85),
  );
  return { body, contentType: 'image/jpeg', ext: 'jpg', width, height };
}

export type { PreparedPhoto };
