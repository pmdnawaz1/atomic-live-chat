import { createMMKV } from 'react-native-mmkv';

/**
 * All persisted state lives in this on-device key-value store. Nothing here
 * is ever synced to a server — chats, settings, and API keys stay on the
 * phone (see PLAN.md §7).
 */
export const storage = createMMKV({ id: 'personal-smart-ai' });

export const zustandMmkvStorage = {
  getItem: (name: string): string | null => storage.getString(name) ?? null,
  setItem: (name: string, value: string): void => {
    storage.set(name, value);
  },
  removeItem: (name: string): void => {
    storage.remove(name);
  },
};
