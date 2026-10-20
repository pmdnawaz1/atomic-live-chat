import { beforeEach, describe, expect, it, jest } from '@jest/globals';

/**
 * Each scenario re-requires `./storage` with fresh mocks: the module resolves
 * its encryption key and opens MMKV at import time, which is exactly the
 * launch path the P0 finding is about.
 */

const mockVault = new Map<string, string>();
const mockBehavior = {
  readsThrow: false,
  writesThrow: false,
  createThrowsForIds: new Set<string>(),
  encryptThrows: false,
};

jest.mock('expo-secure-store', () => ({
  getItem: jest.fn((key: string): string | null => {
    if (mockBehavior.readsThrow) throw new Error('keychain locked');
    return mockVault.has(key) ? (mockVault.get(key) as string) : null;
  }),
  setItem: jest.fn((key: string, value: string): void => {
    if (mockBehavior.writesThrow) throw new Error('keychain unavailable');
    mockVault.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (): Promise<void> => undefined),
}));

jest.mock('expo-crypto', () => ({
  getRandomBytes: jest.fn((n: number): Uint8Array => new Uint8Array(n).fill(7)),
}));

interface FakeMmkv {
  id: string;
  encryptionKey?: string;
  encrypt: (key: string) => void;
  getString: (k: string) => string | undefined;
  set: (k: string, v: string) => void;
  remove: (k: string) => void;
}

const mockInstances: FakeMmkv[] = [];
const mockData = new Map<string, string>();

jest.mock('react-native-mmkv', () => ({
  createMMKV: jest.fn((config?: { id?: string; encryptionKey?: string }): FakeMmkv => {
    const id = config?.id ?? 'default';
    if (mockBehavior.createThrowsForIds.has(id)) throw new Error(`cannot open ${id}`);
    const instance: FakeMmkv = {
      id,
      encryptionKey: config?.encryptionKey,
      encrypt: (key: string) => {
        if (mockBehavior.encryptThrows) throw new Error('recrypt failed');
        instance.encryptionKey = key;
      },
      getString: (k: string) => mockData.get(k),
      set: (k: string, v: string) => void mockData.set(k, v),
      remove: (k: string) => void mockData.delete(k),
    };
    mockInstances.push(instance);
    return instance;
  }),
}));

const CURRENT = 'personal-smart-ai.mmkv-key-v2';
const LEGACY = 'personal-smart-ai.mmkv-key-v1';

async function loadStorage() {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('./storage') as typeof import('./storage');
}

beforeEach(() => {
  mockVault.clear();
  mockData.clear();
  mockInstances.length = 0;
  mockBehavior.readsThrow = false;
  mockBehavior.writesThrow = false;
  mockBehavior.createThrowsForIds.clear();
  mockBehavior.encryptThrows = false;
});

describe('storage launch safety', () => {
  it('creates and persists a fresh key on first launch', async () => {
    const { storage, getStorageHealth } = await loadStorage();
    expect(mockVault.has(CURRENT)).toBe(true);
    expect(getStorageHealth()).toEqual({ persisted: true, detail: null });
    expect(storage.id).toBe('personal-smart-ai');
  });

  it('reuses the current key slot on later launches', async () => {
    mockVault.set(CURRENT, 'existing-key');
    const { storage } = await loadStorage();
    expect((storage as unknown as FakeMmkv).encryptionKey).toBe('existing-key');
  });

  it('migrates a legacy v1 key slot forward without changing the material', async () => {
    mockVault.set(LEGACY, 'legacy-key');
    const { storage, getStorageHealth } = await loadStorage();
    expect((storage as unknown as FakeMmkv).encryptionKey).toBe('legacy-key');
    expect(mockVault.get(CURRENT)).toBe('legacy-key');
    expect(getStorageHealth().persisted).toBe(true);
  });

  it('never throws at import when SecureStore fails; marks health degraded', async () => {
    mockBehavior.readsThrow = true;
    mockBehavior.writesThrow = true;
    let mod: typeof import('./storage') | undefined;
    expect(() => {
      jest.resetModules();
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('./storage') as typeof import('./storage');
    }).not.toThrow();
    expect(mod!.getStorageHealth().persisted).toBe(false);
    expect(mod!.getStorageHealth().detail).toMatch(/ephemeral/);
  });

  it('falls back to a throwaway instance when the encrypted file is unreadable', async () => {
    mockVault.set(CURRENT, 'wrong-key');
    mockBehavior.createThrowsForIds.add('personal-smart-ai');
    const { storage, getStorageHealth, zustandMmkvStorage } = await loadStorage();
    expect((storage as unknown as FakeMmkv).id).toBe('personal-smart-ai-fallback');
    expect(getStorageHealth().persisted).toBe(false);
    // The app stays usable on empty state.
    expect(() => zustandMmkvStorage.setItem('k', 'v')).not.toThrow();
    expect(zustandMmkvStorage.getItem('k')).toBe('v');
  });
});

describe('rotateEncryptionKey', () => {
  it('re-encrypts and persists the fresh key', async () => {
    mockVault.set(CURRENT, 'old-key');
    const { storage, rotateEncryptionKey } = await loadStorage();
    expect(rotateEncryptionKey()).toBe(true);
    const fake = storage as unknown as FakeMmkv;
    expect(fake.encryptionKey).not.toBe('old-key');
    expect(mockVault.get(CURRENT)).toBe(fake.encryptionKey);
  });

  it('keeps the old key when re-encryption fails', async () => {
    mockVault.set(CURRENT, 'old-key');
    mockBehavior.encryptThrows = true;
    const { storage, rotateEncryptionKey } = await loadStorage();
    expect(rotateEncryptionKey()).toBe(false);
    expect((storage as unknown as FakeMmkv).encryptionKey).toBe('old-key');
    expect(mockVault.get(CURRENT)).toBe('old-key');
  });

  it('rolls back the re-encryption when the new key cannot persist', async () => {
    mockVault.set(CURRENT, 'old-key');
    const { storage, rotateEncryptionKey } = await loadStorage();
    mockBehavior.writesThrow = true;
    expect(rotateEncryptionKey()).toBe(false);
    // Rolled back to the persisted key material.
    expect((storage as unknown as FakeMmkv).encryptionKey).toBe('old-key');
    expect(mockVault.get(CURRENT)).toBe('old-key');
  });

  it('refuses to rotate while degraded', async () => {
    mockBehavior.readsThrow = true;
    mockBehavior.writesThrow = true;
    const { rotateEncryptionKey } = await loadStorage();
    expect(rotateEncryptionKey()).toBe(false);
  });
});
