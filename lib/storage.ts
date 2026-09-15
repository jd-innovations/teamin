import * as SecureStore from 'expo-secure-store';

/**
 * Small async key/value store for local preferences (theme, font scale).
 * Native implementation backed by expo-secure-store. Web uses storage.web.ts.
 * Values must be short strings; SecureStore caps each value at 2 KB.
 */
export const storage = {
  async getItem(key: string): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      // Preferences are non-critical; fail silently.
    }
  },
  async removeItem(key: string): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // ignore
    }
  },
};
