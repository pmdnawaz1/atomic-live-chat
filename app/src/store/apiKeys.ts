import * as SecureStore from 'expo-secure-store';
import type { SearchProviderId } from '../types';

/**
 * Brave/Tavily API keys live in the OS keychain/keystore (expo-secure-store),
 * not in the MMKV-backed settings blob. MMKV is encrypted at rest, but keys
 * deserve the platform credential store: hardware-backed on modern devices,
 * excluded from app-data backups, and unreachable to anything that only
 * manages to read the MMKV file.
 *
 * Reads/writes are synchronous (the settings store hydrates at import time).
 * expo-secure-store has no sync delete, so clearing writes an empty-string
 * tombstone synchronously and fires the real async delete best-effort; reads
 * treat '' as absent.
 */

const KEY_PREFIX = 'personal-smart-ai.apikey.';

/** Providers whose keys we persist. DuckDuckGo is keyless. */
const KEYED_PROVIDERS: SearchProviderId[] = ['brave', 'tavily'];

function slotFor(provider: SearchProviderId): string {
  return `${KEY_PREFIX}${provider}`;
}

export function getApiKey(provider: SearchProviderId): string | null {
  try {
    const value = SecureStore.getItem(slotFor(provider));
    return value ? value : null;
  } catch {
    // Keychain locked/unavailable: behave as "no key" rather than crashing.
    return null;
  }
}

export function setApiKey(provider: SearchProviderId, key: string): void {
  const trimmed = key.trim();
  if (!trimmed) throw new Error('API key must not be empty.');
  try {
    SecureStore.setItem(slotFor(provider), trimmed);
  } catch {
    throw new Error('Could not save the API key on this device.');
  }
}

export function deleteApiKey(provider: SearchProviderId): void {
  const slot = slotFor(provider);
  try {
    SecureStore.setItem(slot, '');
  } catch {
    // Tombstone failed; the async delete below is the remaining chance.
  }
  SecureStore.deleteItemAsync(slot).catch(() => undefined);
}

/** Synchronous snapshot of every stored provider key (for store hydration). */
export function loadAllApiKeys(): Partial<Record<SearchProviderId, string>> {
  const keys: Partial<Record<SearchProviderId, string>> = {};
  for (const provider of KEYED_PROVIDERS) {
    const value = getApiKey(provider);
    if (value) keys[provider] = value;
  }
  return keys;
}

/**
 * One-way move of pre-SecureStore keys (settings v0 MMKV blob) into the
 * keychain. Providers that already have a SecureStore value are left alone —
 * the keychain copy is newer than any legacy blob by construction.
 */
export function migrateLegacyApiKeys(legacy: unknown): void {
  if (!legacy || typeof legacy !== 'object') return;
  for (const provider of KEYED_PROVIDERS) {
    const candidate = (legacy as Record<string, unknown>)[provider];
    if (typeof candidate !== 'string' || !candidate.trim()) continue;
    if (getApiKey(provider)) continue;
    try {
      SecureStore.setItem(slotFor(provider), candidate.trim());
    } catch {
      // Migration is best-effort; the legacy blob keeps working in memory
      // until the user re-saves the key.
    }
  }
}
