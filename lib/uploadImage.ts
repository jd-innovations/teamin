/**
 * Reads a picked photo for upload, capped at `maxSide` pixels on its longest side.
 *
 * iOS: read as-is for now. The picker already re-encodes to JPEG (quality 0.8, no location data);
 * resizing before upload needs expo-image-manipulator, planned for build 1.0.4. Display is already
 * resized server-side (lib/imageSize.ts). Web: uploadImage.web.ts redraws through a canvas.
 */
import { readImage, type ImageBytes } from '@/lib/imageUpload';

export { UPLOAD_MAX_SIDE } from '@/lib/uploadSizes';

export async function readUploadImage(uri: string, _maxSide: number): Promise<ImageBytes> {
  return readImage(uri);
}
