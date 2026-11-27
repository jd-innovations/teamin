import { sizedImageUrlFor } from '@/lib/imageSize';

const BASE = 'https://abc.supabase.co';
const PUB = `${BASE}/storage/v1/object/public`;

describe('sizedImageUrlFor', () => {
  it('rewrites public Storage URLs of this project to the render endpoint', () => {
    expect(sizedImageUrlFor(BASE, `${PUB}/listing-images/u/l/0-x.jpg`, 'thumb')).toBe(
      `${BASE}/storage/v1/render/image/public/listing-images/u/l/0-x.jpg?width=1080&height=1080&resize=contain&quality=75`,
    );
  });

  it('crops avatars square', () => {
    expect(sizedImageUrlFor(`${BASE}/`, `${PUB}/avatars/u/a.jpg`, 'avatar')).toBe(
      `${BASE}/storage/v1/render/image/public/avatars/u/a.jpg?width=192&height=192&resize=cover&quality=75`,
    );
  });

  it('leaves everything else alone', () => {
    for (const url of [
      'file:///tmp/pick.jpg',
      'blob:https://jointeamin.com/123',
      'https://other.supabase.co/storage/v1/object/public/avatars/a.jpg',
      `${BASE}/storage/v1/object/sign/chat-images/a.jpg?token=t`,
      `${PUB}/avatars/a.jpg?width=10`,
    ]) {
      expect(sizedImageUrlFor(BASE, url, 'large')).toBe(url);
    }
    expect(sizedImageUrlFor('', `${PUB}/avatars/a.jpg`, 'large')).toBe(`${PUB}/avatars/a.jpg`);
  });
});
