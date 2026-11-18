/**
 * Turns a picked photo into upload bytes. iOS: the image picker already
 * re-encodes to JPEG (quality < 1), which drops location metadata, so the file
 * is read as-is. Web uses chatPhoto.web.ts, which re-encodes through a canvas.
 */
import { readImage, type ImageBytes } from '@/lib/imageUpload';

export interface PreparedPhoto {
  /** Raw bytes on iOS (see lib/imageUpload); the web version passes a typed Blob. */
  body: ArrayBuffer | Blob;
  contentType: ImageBytes['contentType'];
  ext: ImageBytes['ext'];
  width: number;
  height: number;
}

export async function preparePhoto(uri: string, width: number, height: number): Promise<PreparedPhoto> {
  const image = await readImage(uri);
  return { ...image, width, height };
}
