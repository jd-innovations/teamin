import * as SecureStore from 'expo-secure-store';

/**
 * Small async key/value store for local preferences and the auth session.
 * Native implementation backed by expo-secure-store. Web uses storage.web.ts.
 *
 * SecureStore caps each value at 2 KB and a Supabase session is larger, so
 * values are transparently split into chunks: "<key>" holds a header
 * "chunks:<n>" and "<key>.<i>" hold the pieces.
 */

const CHUNK_SIZE = 1800;
const HEADER = 'chunks:';

export const storage = {
  async getItem(key: string): Promise<string | null> {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value === null || !value.startsWith(HEADER)) return value;
      const count = Number(value.slice(HEADER.length));
      const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
      return parts.some((p) => p === null) ? null : parts.join('');
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    try {
      await storage.removeItem(key);
      if (value.length <= CHUNK_SIZE) {
        await SecureStore.setItemAsync(key, value);
        return;
      }
      const count = Math.ceil(value.length / CHUNK_SIZE);
      await Promise.all(
        Array.from({ length: count }, (_, i) => SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE))),
      );
      await SecureStore.setItemAsync(key, `${HEADER}${count}`);
    } catch {
      // Preferences and sessions are recoverable; fail silently.
    }
  },
  async removeItem(key: string): Promise<void> {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value?.startsWith(HEADER)) {
        const count = Number(value.slice(HEADER.length));
        await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(`${key}.${i}`)));
      }
      await SecureStore.deleteItemAsync(key);
    } catch {
      // ignore
    }
  },
};
