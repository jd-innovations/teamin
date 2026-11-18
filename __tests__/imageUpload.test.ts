import { UnsupportedImageError, imageUploadErrorText, isImageUploadError, readImage } from '@/lib/imageUpload';

function mockFetchBytes(bytes: number[]) {
  const buffer = new Uint8Array([...bytes, ...new Array(32).fill(0)]).buffer;
  globalThis.fetch = jest.fn().mockResolvedValue({ arrayBuffer: () => Promise.resolve(buffer) }) as unknown as typeof fetch;
}

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

describe('readImage', () => {
  it.each([
    ['JPEG', [0xff, 0xd8, 0xff, 0xe0], 'image/jpeg', 'jpg'],
    ['PNG', [0x89, ...ascii('PNG'), 0x0d, 0x0a], 'image/png', 'png'],
    ['WebP', [...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')], 'image/webp', 'webp'],
    ['HEIC', [0, 0, 0, 0x18, ...ascii('ftypheic')], 'image/heic', 'heic'],
  ])('detects %s from the file signature', async (_name, bytes, contentType, ext) => {
    mockFetchBytes(bytes);
    const image = await readImage('file:///photo');
    expect(image.contentType).toBe(contentType);
    expect(image.ext).toBe(ext);
    expect(image.body).toBeInstanceOf(ArrayBuffer);
  });

  it('refuses files that are not images, whatever their name', async () => {
    mockFetchBytes(ascii('<html><script>'));
    await expect(readImage('file:///photo.jpg')).rejects.toBeInstanceOf(UnsupportedImageError);
  });

  it('refuses an empty file', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }) as unknown as typeof fetch;
    await expect(readImage('file:///empty')).rejects.toBeInstanceOf(UnsupportedImageError);
  });
});

describe('upload error text', () => {
  it('explains an unsupported format, including the storage mime error', () => {
    expect(imageUploadErrorText(new UnsupportedImageError())).toMatch(/format/);
    expect(imageUploadErrorText({ message: 'mime type text/plain is not supported' })).toMatch(/format/);
  });

  it('explains a photo that is too large', () => {
    expect(imageUploadErrorText({ message: 'The object exceeded the maximum allowed size' })).toMatch(/too large/);
    expect(imageUploadErrorText({ statusCode: 413 })).toMatch(/too large/);
  });

  it('falls back to a connection message', () => {
    expect(imageUploadErrorText(new Error('network down'))).toMatch(/connection/);
  });

  it('tells photo errors apart from database errors', () => {
    expect(isImageUploadError(new UnsupportedImageError())).toBe(true);
    expect(isImageUploadError({ statusCode: '413' })).toBe(true);
    expect(isImageUploadError({ code: '42501', message: 'permission denied' })).toBe(false);
  });
});
