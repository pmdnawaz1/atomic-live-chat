import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockVault = new Map<string, string>();
let mockWritesThrow = false;

jest.mock('expo-secure-store', () => ({
  getItem: jest.fn((key: string): string | null =>
    mockVault.has(key) ? (mockVault.get(key) as string) : null
  ),
  setItem: jest.fn((key: string, value: string): void => {
    if (mockWritesThrow) throw new Error('keychain unavailable');
    mockVault.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string): Promise<void> => {
    mockVault.delete(key);
  }),
}));

const mockMmkv = new Map<string, string>();

jest.mock('./storage', () => ({
  zustandMmkvStorage: {
    getItem: jest.fn((name: string): string | null => mockMmkv.get(name) ?? null),
    setItem: jest.fn((name: string, value: string): void => void mockMmkv.set(name, value)),
    removeItem: jest.fn((name: string): void => void mockMmkv.delete(name)),
  },
  getStorageHealth: jest.fn(() => ({ persisted: true, detail: null })),
  rotateEncryptionKey: jest.fn(() => true),
}));

jest.mock('../personas', () => ({ DEFAULT_PERSONA_ID: 'general' }));
jest.mock('../models/catalog', () => ({ DEFAULT_MODEL_ID: 'test-model' }));
jest.mock('../search', () => ({ DEFAULT_SEARCH_PROVIDER: 'duckduckgo' }));

import { migrateSettingsState, SETTINGS_STORAGE_VERSION } from './settingsStore';

function loadStore() {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('./settingsStore') as typeof import('./settingsStore');
}

beforeEach(() => {
  mockVault.clear();
  mockMmkv.clear();
  mockWritesThrow = false;
});

describe('settings storage versioning', () => {
  it('is at version 1 with a migrate function wired', () => {
    expect(SETTINGS_STORAGE_VERSION).toBe(1);
    expect(typeof migrateSettingsState).toBe('function');
  });

  it('leaves current-version state untouched', () => {
    const state = { hasOnboarded: true, appearance: 'dark' };
    expect(migrateSettingsState(state, 1)).toBe(state);
  });

  it('migrates a v0 blob: keys move to SecureStore, everything else carries over', () => {
    const migrated = migrateSettingsState(
      {
        activePersonaId: 'code',
        activeModelId: 'm1',
        searchProviderId: 'brave',
        apiKeys: { brave: 'legacy-key' },
        downloadedModelIds: ['m1', 42],
        hasOnboarded: true,
        customModels: [],
        appearance: 'dark',
      },
      0
    ) as Record<string, unknown>;
    // Legacy key reached the keychain and the merged state.
    expect(mockVault.get('personal-smart-ai.apikey.brave')).toBe('legacy-key');
    expect(migrated['apiKeys']).toEqual({ brave: 'legacy-key' });
    // Upgraders keep their settings — no onboarding replay.
    expect(migrated['hasOnboarded']).toBe(true);
    expect(migrated['appearance']).toBe('dark');
    expect(migrated['activePersonaId']).toBe('code');
    expect(migrated['downloadedModelIds']).toEqual(['m1']);
  });

  it('fills safe defaults for missing or corrupt v0 fields', () => {
    const migrated = migrateSettingsState(
      { appearance: 'neon', hasOnboarded: 'yes', searchProviderId: 'google' },
      0
    ) as Record<string, unknown>;
    expect(migrated['appearance']).toBe('system');
    expect(migrated['hasOnboarded']).toBe(false);
    expect(migrated['searchProviderId']).toBe('duckduckgo');
    expect(migrated['activePersonaId']).toBe('general');
    expect(migrated['activeModelId']).toBe('test-model');
    expect(migrated['downloadedModelIds']).toEqual([]);
    expect(migrated['customModels']).toEqual([]);
    expect(migrated).not.toHaveProperty('apiKeys');
  });

  it('never lets a newer keychain value lose to a stale blob', () => {
    mockVault.set('personal-smart-ai.apikey.brave', 'new-key');
    const migrated = migrateSettingsState({ apiKeys: { brave: 'stale-key' } }, 0) as Record<
      string,
      unknown
    >;
    expect(mockVault.get('personal-smart-ai.apikey.brave')).toBe('new-key');
    expect(migrated['apiKeys']).toEqual({ brave: 'new-key' });
  });
});

describe('SecureStore-backed apiKeys in the store', () => {
  it('setApiKey writes the keychain and mirrors state', () => {
    const { useSettingsStore } = loadStore();
    useSettingsStore.getState().setApiKey('tavily', 'tv-1');
    expect(mockVault.get('personal-smart-ai.apikey.tavily')).toBe('tv-1');
    expect(useSettingsStore.getState().apiKeys['tavily']).toBe('tv-1');
  });

  it('setApiKey leaves state untouched when the keychain write fails', () => {
    const { useSettingsStore } = loadStore();
    mockWritesThrow = true;
    expect(() => useSettingsStore.getState().setApiKey('brave', 'brv-1')).toThrow(/Could not save/);
    expect(useSettingsStore.getState().apiKeys['brave']).toBeUndefined();
  });

  it('clearApiKey removes the keychain value and the mirror', () => {
    const { useSettingsStore } = loadStore();
    useSettingsStore.getState().setApiKey('brave', 'brv-1');
    useSettingsStore.getState().clearApiKey('brave');
    expect(useSettingsStore.getState().apiKeys['brave']).toBeUndefined();
    // Tombstoned synchronously, so reads are null even before async delete.
    expect(useSettingsStore.getState().apiKeys).toEqual({});
  });

  it('hydrates apiKeys from the keychain, never from MMKV', () => {
    mockVault.set('personal-smart-ai.apikey.brave', 'brv-persisted');
    const { useSettingsStore } = loadStore();
    expect(useSettingsStore.getState().apiKeys).toEqual({ brave: 'brv-persisted' });
  });

  it('persists everything except apiKeys to MMKV', () => {
    const { useSettingsStore } = loadStore();
    useSettingsStore.getState().setApiKey('brave', 'brv-1');
    useSettingsStore.getState().setAppearance('dark');
    const raw = mockMmkv.get('settings');
    expect(raw).toBeDefined();
    expect(JSON.parse(raw as string).state).not.toHaveProperty('apiKeys');
    expect(JSON.parse(raw as string).state.appearance).toBe('dark');
    expect(JSON.parse(raw as string).version).toBe(1);
  });
});
