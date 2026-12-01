/**
 * Reads a picked photo for upload, capped at `maxSide` pixels on its longest side.
 *
 * iOS: expo-image-manipulator (from build 1.0.4) scales the photo down if it's larger and re-encodes it as JPEG, which
 * also drops EXIF (including location). Builds without that native module, or a photo it can't decode, upload the
 * picker's file as-is (already JPEG at quality 0.8, no location). Display is resized server-side either way
 * (lib/imageSize.ts). Web: uploadImage.web.ts redraws through a canvas.
 */
import { requireOptionalNativeModule } from 'expo';

import { readImage, type ImageBytes } from '@/lib/imageUpload';

export { UPLOAD_MAX_SIDE } from '@/lib/uploadSizes';

const QUALITY = 0.85;

// Checked first: importing expo-image-manipulator on a build without its native module throws.
const hasManipulator = requireOptionalNativeModule('ExpoImageManipulator') !== null;

export async function readUploadImage(uri: string, maxSide: number): Promise<ImageBytes> {
  if (!hasManipulator) return readImage(uri);
  try {
    const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
    const original = await ImageManipulator.manipulate(uri).renderAsync();
    const { width, height } = original;
    original.release();
    const context = ImageManipulator.manipulate(uri);
    if (Math.max(width, height) > maxSide) context.resize(width >= height ? { width: maxSide } : { height: maxSide });
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ compress: QUALITY, format: SaveFormat.JPEG });
    image.release();
    return readImage(saved.uri);
  } catch {
    return readImage(uri);
  }
}
