import { createMMKV } from 'react-native-mmkv';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

const ENCRYPTION_KEY_ID = 'personal-smart-ai.mmkv-key-v1';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Chat content (including whatever the Health and Psychological Support
 * personas end up holding) deserves encryption at rest, not just an
 * on-device-only promise. The key itself lives in the OS keychain/keystore
 * (via expo-secure-store), not in MMKV alongside the data it protects — a
 * leaked/backed-up MMKV file alone shouldn't be enough to read the data.
 *
 * Both `SecureStore.getItem`/`setItem` and `Crypto.getRandomBytes` have
 * synchronous variants, which matters here: MMKV instances (and therefore
 * this module, and the zustand stores built on it) are created at import
 * time, so the key has to be resolvable synchronously too — no async
 * bootstrap/loading-gate screen needed before the rest of the app can read
 * its own storage.
 */
function getOrCreateEncryptionKey(): string {
  const existing = SecureStore.getItem(ENCRYPTION_KEY_ID);
  if (existing) return existing;
  const key = bytesToHex(Crypto.getRandomBytes(32));
  SecureStore.setItem(ENCRYPTION_KEY_ID, key);
  return key;
}

/**
 * All persisted state lives in this on-device key-value store. Nothing here
 * is ever synced to a server — chats, settings, and API keys stay on the
 * phone (see docs/project-plan.md §7), and now stay encrypted on the phone too.
 */
export const storage = createMMKV({
  id: 'personal-smart-ai',
  encryptionKey: getOrCreateEncryptionKey(),
  encryptionType: 'AES-256',
});

export const zustandMmkvStorage = {
  getItem: (name: string): string | null => storage.getString(name) ?? null,
  setItem: (name: string, value: string): void => {
    storage.set(name, value);
  },
  removeItem: (name: string): void => {
    storage.remove(name);
  },
};
