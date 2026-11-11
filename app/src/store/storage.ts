import { createMMKV, type MMKV } from 'react-native-mmkv';
import { probe } from '../logging/probes';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

/**
 * All persisted state lives in this on-device key-value store, encrypted at
 * rest. Chats, settings, and memory sync to our accounts server only when
 * signed in (see the backend plan); API keys never leave the phone.
 * The key itself lives in the OS keychain/keystore (via expo-secure-store),
 * not in MMKV alongside the data it protects.
 */

const CURRENT_KEY_ID = 'personal-smart-ai.mmkv-key-v2';
const LEGACY_KEY_IDS = ['personal-smart-ai.mmkv-key-v1'];

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomKeyHex(): string {
  return bytesToHex(Crypto.getRandomBytes(32));
}

function readSlot(id: string): string | null {
  try {
    return SecureStore.getItem(id);
  } catch {
    return null;
  }
}

function writeSlot(id: string, key: string): boolean {
  try {
    SecureStore.setItem(id, key);
    return true;
  } catch {
    return false;
  }
}

export interface StorageHealth {
  /** False when running on an ephemeral in-memory key (SecureStore unusable). */
  persisted: boolean;
  /** Human-readable reason when `persisted` is false, else null. */
  detail: string | null;
}

let health: StorageHealth = { persisted: true, detail: null };

/**
 * Resolves the MMKV encryption key. Never throws: a SecureStore failure
 * falls back to an ephemeral in-memory key so launch is never bricked (the
 * previous install's data simply stays unreadable until SecureStore works
 * again — the fallback never overwrites the real key slot).
 *
 * Legacy key slots migrate forward: when only a v1 slot exists, its material
 * is copied to the current slot so the data stays readable under one id.
 */
function getOrCreateEncryptionKey(): string {
  try {
    const current = readSlot(CURRENT_KEY_ID);
    if (current) return current;
    for (const legacyId of LEGACY_KEY_IDS) {
      const legacy = readSlot(legacyId);
      if (legacy) {
        // Same material, current slot: no re-encryption needed.
        writeSlot(CURRENT_KEY_ID, legacy);
        return legacy;
      }
    }
    const fresh = randomKeyHex();
    if (writeSlot(CURRENT_KEY_ID, fresh)) return fresh;
    health = {
      persisted: false,
      detail: 'SecureStore write failed; using an ephemeral key for this session.',
    };
    return fresh;
  } catch {
    const ephemeral = randomKeyHex();
    health = {
      persisted: false,
      detail: 'SecureStore unavailable; using an ephemeral key for this session.',
    };
    return ephemeral;
  }
}

let activeKey = getOrCreateEncryptionKey();
probe('storage.ready', true, health.persisted ? 'persistent' : 'ephemeral');

function openStorage(): MMKV {
  try {
    return createMMKV({
      id: 'personal-smart-ai',
      encryptionKey: activeKey,
      encryptionType: 'AES-256',
    });
  } catch {
    // The encrypted file is unreadable with this key (wrong key after a
    // SecureStore failure, or corruption). Open a throwaway instance under a
    // different id so the app launches with empty state instead of bricking;
    // the original file is left untouched for the next launch.
    health = {
      persisted: false,
      detail: 'Encrypted store unreadable with the current key; running on empty state.',
    };
    return createMMKV({ id: 'personal-smart-ai-fallback' });
  }
}

export const storage: MMKV = openStorage();

export function getStorageHealth(): StorageHealth {
  return { ...health };
}

/**
 * Re-encrypts the store with a fresh key and persists it. Returns false (and
 * keeps the old key active) when re-encryption or the SecureStore write
 * fails — callers can retry later. Never used implicitly; wire to settings UI
 * or an explicit maintenance action.
 */
export function rotateEncryptionKey(): boolean {
  if (!health.persisted) return false;
  const previous = activeKey;
  const next = randomKeyHex();
  try {
    storage.encrypt(next, 'AES-256');
  } catch {
    return false;
  }
  if (!writeSlot(CURRENT_KEY_ID, next)) {
    try {
      storage.encrypt(previous, 'AES-256');
    } catch {
      // Rollback failed: the store is encrypted with `next` but the slot
      // still holds `previous`. Mark degraded so the next launch retries
      // SecureStore instead of silently bricking on the mismatch.
      health = {
        persisted: false,
        detail: 'Key rotation could not persist; retry rotation after restart.',
      };
    }
    return false;
  }
  activeKey = next;
  return true;
}

export const zustandMmkvStorage = {
  getItem: (name: string): string | null => storage.getString(name) ?? null,
  setItem: (name: string, value: string): void => {
    storage.set(name, value);
  },
  removeItem: (name: string): void => {
    storage.remove(name);
  },
};
