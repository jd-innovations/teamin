/**
 * Reads a picked image for upload to Supabase Storage.
 *
 * Uploads must send raw bytes, not a Blob: storage-js wraps a Blob in multipart form data, and the
 * part's type comes from blob.type, which React Native's fetch leaves empty for local files. The
 * server then sees text/plain and the buckets (images only) reject it. With an ArrayBuffer,
 * storage-js sends the bytes as the body and our contentType as the header.
 *
 * The type comes from the file's own signature rather than the picker or the file name, so a
 * mislabeled file can't claim to be an image. Anything else is refused before upload.
 */
export type ImageContentType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic';

export interface ImageBytes {
  body: ArrayBuffer;
  contentType: ImageContentType;
  ext: 'jpg' | 'png' | 'webp' | 'heic';
}

export class UnsupportedImageError extends Error {
  constructor() {
    super('unsupported_image');
  }
}

function detect(bytes: Uint8Array): Pick<ImageBytes, 'contentType' | 'ext'> | null {
  const at = (i: number) => bytes[i] ?? -1;
  const ascii = (start: number, text: string) => [...text].every((c, i) => at(start + i) === c.charCodeAt(0));
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return { contentType: 'image/jpeg', ext: 'jpg' };
  if (at(0) === 0x89 && ascii(1, 'PNG')) return { contentType: 'image/png', ext: 'png' };
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return { contentType: 'image/webp', ext: 'webp' };
  if (ascii(4, 'ftyp') && ['heic', 'heix', 'mif1', 'msf1', 'heim', 'heis'].some((brand) => ascii(8, brand))) {
    return { contentType: 'image/heic', ext: 'heic' };
  }
  return null;
}

export async function readImage(uri: string): Promise<ImageBytes> {
  const body = await (await fetch(uri)).arrayBuffer();
  const type = detect(new Uint8Array(body, 0, Math.min(body.byteLength, 16)));
  if (!type) throw new UnsupportedImageError();
  return { body, ...type };
}

export type GroupFileType = Exclude<ImageContentType, 'image/heic'> | 'application/pdf';

export interface FileBytes {
  body: ArrayBuffer;
  contentType: GroupFileType;
  ext: 'jpg' | 'png' | 'webp' | 'pdf';
}

/**
 * Reads a group file (PDF, JPEG, PNG or WebP). Like readImage, the type comes from the file's own
 * signature, never its name. HEIC isn't accepted here: the group-files bucket doesn't allow it.
 */
export async function readGroupFile(uri: string): Promise<FileBytes> {
  const body = await (await fetch(uri)).arrayBuffer();
  const head = new Uint8Array(body, 0, Math.min(body.byteLength, 16));
  if ([...'%PDF-'].every((c, i) => head[i] === c.charCodeAt(0))) return { body, contentType: 'application/pdf', ext: 'pdf' };
  const type = detect(head);
  if (!type || type.contentType === 'image/heic') throw new UnsupportedImageError();
  return { body, contentType: type.contentType, ext: type.ext as FileBytes['ext'] };
}

/** Whether an error came from reading or uploading a photo (rather than a database write). */
export function isImageUploadError(e: unknown): boolean {
  const err = e as { message?: string; statusCode?: string | number } | null;
  return (
    e instanceof UnsupportedImageError ||
    /mime type|invalid_mime|maximum allowed size|payload too large/i.test(err?.message ?? '') ||
    String(err?.statusCode) === '413'
  );
}

/** User-facing text for a failed photo upload. */
export function imageUploadErrorText(e: unknown): string {
  const err = e as { message?: string; statusCode?: string | number } | null;
  const msg = err?.message ?? '';
  if (e instanceof UnsupportedImageError || /mime type|invalid_mime/i.test(msg)) return "That photo format isn't supported. Try a JPEG or PNG.";
  if (/maximum allowed size|too large|413/i.test(msg) || String(err?.statusCode) === '413') return 'That photo is too large. Try a smaller one.';
  return 'Could not upload the photo. Check your connection and try again.';
}
