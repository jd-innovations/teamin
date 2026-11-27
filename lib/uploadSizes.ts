/** Longest side, in pixels, that each kind of photo is resized to before upload (lib/uploadImage). */
export const UPLOAD_MAX_SIDE = {
  listing: 2048,
  cover: 1600,
  avatar: 512,
} as const;
