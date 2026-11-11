import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockVault = new Map<string, string>();
let mockSyncReadsThrow = false;
let mockSyncWritesThrow = false;

jest.mock('expo-secure-store', () => ({
  getItem: jest.fn((key: string): string | null => {
    if (mockSyncReadsThrow) throw new Error('keychain locked');
    return mockVault.has(key) ? (mockVault.get(key) as string) : null;
  }),
  setItem: jest.fn((key: string, value: string): void => {
    if (mockSyncWritesThrow) throw new Error('keychain unavailable');
    mockVault.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string): Promise<void> => {
    mockVault.delete(key);
  }),
}));

import {
  deleteApiKey,
  getApiKey,
  loadAllApiKeys,
  migrateLegacyApiKeys,
  setApiKey,
} from './apiKeys';

beforeEach(() => {
  mockVault.clear();
  mockSyncReadsThrow = false;
  mockSyncWritesThrow = false;
});

describe('SecureStore-backed API keys', () => {
  it('round-trips a key per provider', () => {
    setApiKey('brave', '  brv-123  ');
    expect(getApiKey('brave')).toBe('brv-123');
    expect(getApiKey('tavily')).toBeNull();
    expect(loadAllApiKeys()).toEqual({ brave: 'brv-123' });
  });

  it('rejects empty keys without touching the mockVault', () => {
    expect(() => setApiKey('brave', '   ')).toThrow(/must not be empty/);
    expect(mockVault.size).toBe(0);
  });

  it('surfaces SecureStore write failures instead of silently dropping the key', () => {
    mockSyncWritesThrow = true;
    expect(() => setApiKey('brave', 'brv-123')).toThrow(/Could not save/);
  });

  it('reads null when the keychain is locked', () => {
    setApiKey('brave', 'brv-123');
    mockSyncReadsThrow = true;
    expect(getApiKey('brave')).toBeNull();
    expect(loadAllApiKeys()).toEqual({});
  });

  it('clears synchronously: reads go null immediately', () => {
    setApiKey('brave', 'brv-123');
    deleteApiKey('brave');
    expect(getApiKey('brave')).toBeNull();
    expect(loadAllApiKeys()).toEqual({});
  });

  it('migrates legacy MMKV keys without clobbering newer keychain values', () => {
    setApiKey('brave', 'new-key');
    migrateLegacyApiKeys({ brave: 'legacy-key', tavily: 'legacy-tavily', duckduckgo: 'x' });
    expect(getApiKey('brave')).toBe('new-key');
    expect(getApiKey('tavily')).toBe('legacy-tavily');
  });

  it('ignores malformed legacy blobs', () => {
    expect(() => {
      migrateLegacyApiKeys(null);
      migrateLegacyApiKeys('nope');
      migrateLegacyApiKeys({ brave: 42, tavily: '  ' });
    }).not.toThrow();
    expect(loadAllApiKeys()).toEqual({});
  });
});
