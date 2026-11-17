/**
 * Turns a picked photo into upload bytes. iOS: the image picker already
 * re-encodes to JPEG (quality < 1), which drops location metadata, so the file
 * is read as-is. Web uses chatPhoto.web.ts, which re-encodes through a canvas.
 */
export interface PreparedPhoto {
  body: Blob;
  contentType: 'image/jpeg';
  ext: 'jpg';
  width: number;
  height: number;
}

export async function preparePhoto(uri: string, width: number, height: number): Promise<PreparedPhoto> {
  const body = await (await fetch(uri)).blob();
  return { body, contentType: 'image/jpeg', ext: 'jpg', width, height };
}
