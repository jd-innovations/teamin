/**
 * Web: draws the picked file onto a canvas and exports a fresh JPEG, capped at `maxSide` pixels on
 * the longest side (same approach as chat photos in chatPhoto.web.ts). This also drops EXIF,
 * including GPS location. Transparent areas are filled white, since JPEG has no alpha.
 *
 * If the browser can't decode the file (HEIC in most browsers), it falls back to the original bytes,
 * which readImage still checks by signature.
 */
import { readImage, type ImageBytes } from '@/lib/imageUpload';

export { UPLOAD_MAX_SIDE } from '@/lib/uploadSizes';

const QUALITY = 0.85;

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('decode_failed'));
    el.src = uri;
  });
}

export async function readUploadImage(uri: string, maxSide: number): Promise<ImageBytes> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(uri);
  } catch {
    return readImage(uri);
  }
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return readImage(uri);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  if (!blob) return readImage(uri);
  return { body: await blob.arrayBuffer(), contentType: 'image/jpeg', ext: 'jpg' };
}
