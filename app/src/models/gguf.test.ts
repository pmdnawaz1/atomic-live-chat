import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///data/app/files/',
  cacheDirectory: 'file:///data/app/cache/',
  getInfoAsync: jest.fn(),
  makeDirectoryAsync: jest.fn(),
  copyAsync: jest.fn(),
  deleteAsync: jest.fn(),
}));

import * as FileSystem from 'expo-file-system/legacy';
import {
  deleteGgufFile,
  importGgufFile,
  isEvictableCacheUri,
  migrateCachedCustomModels,
  persistentGgufDir,
  persistentGgufUri,
} from './gguf';

const fsMock = FileSystem as unknown as {
  getInfoAsync: jest.Mock<(uri: string) => Promise<{ exists: boolean }>>;
  makeDirectoryAsync: jest.Mock<() => Promise<void>>;
  copyAsync: jest.Mock<() => Promise<void>>;
  deleteAsync: jest.Mock<() => Promise<void>>;
};

beforeEach(() => {
  fsMock.getInfoAsync.mockReset().mockResolvedValue({ exists: true });
  fsMock.makeDirectoryAsync.mockReset().mockResolvedValue(undefined);
  fsMock.copyAsync.mockReset().mockResolvedValue(undefined);
  fsMock.deleteAsync.mockReset().mockResolvedValue(undefined);
});

describe('persistent GGUF paths', () => {
  it('lives under the document dir, never the cache', () => {
    expect(persistentGgufDir('file:///data/app/files/')).toBe(
      'file:///data/app/files/gguf-models/'
    );
    expect(persistentGgufDir('file:///data/app/files')).toBe('file:///data/app/files/gguf-models/');
    expect(persistentGgufDir(null)).toBeNull();
    const uri = persistentGgufUri('file:///data/app/files/', 'qwen.gguf')!;
    expect(uri.startsWith('file:///data/app/files/gguf-models/')).toBe(true);
    expect(uri.endsWith('qwen.gguf')).toBe(true);
  });
});

describe('isEvictableCacheUri', () => {
  const cache = 'file:///data/app/cache/';
  it('flags cache locations on both platforms', () => {
    expect(isEvictableCacheUri('file:///data/app/cache/DocumentPicker/x.gguf', cache)).toBe(true);
    expect(isEvictableCacheUri('file:///var/mobile/Library/Caches/x.gguf', null)).toBe(true);
  });
  it('accepts persistent and non-file URIs', () => {
    expect(isEvictableCacheUri('file:///data/app/files/gguf-models/x.gguf', cache)).toBe(false);
    expect(isEvictableCacheUri('content://media/x.gguf', cache)).toBe(false);
  });
});

describe('importGgufFile', () => {
  it('copies into the persistent dir and drops the cache copy', async () => {
    const dest = await importGgufFile('file:///data/app/cache/DocumentPicker/x.gguf', 'x.gguf');
    expect(dest.startsWith('file:///data/app/files/gguf-models/')).toBe(true);
    expect(fsMock.makeDirectoryAsync).toHaveBeenCalledWith(
      'file:///data/app/files/gguf-models/',
      expect.objectContaining({ intermediates: true })
    );
    expect(fsMock.copyAsync).toHaveBeenCalledWith({
      from: 'file:///data/app/cache/DocumentPicker/x.gguf',
      to: dest,
    });
    expect(fsMock.deleteAsync).toHaveBeenCalledWith(
      'file:///data/app/cache/DocumentPicker/x.gguf',
      expect.anything()
    );
  });
});

describe('migrateCachedCustomModels', () => {
  it('moves cache entries and reports evicted ones', async () => {
    fsMock.getInfoAsync.mockImplementation(async (uri: string) => ({
      exists: !uri.includes('gone.gguf'),
    }));
    const { moved, missing } = await migrateCachedCustomModels([
      { id: 'custom:1', uri: 'file:///data/app/cache/DocumentPicker/a.gguf' },
      { id: 'custom:2', uri: 'file:///data/app/files/gguf-models/b.gguf' },
      { id: 'custom:3', uri: 'file:///data/app/cache/DocumentPicker/gone.gguf' },
    ]);
    expect(moved).toHaveLength(1);
    expect(moved[0]!.id).toBe('custom:1');
    expect(moved[0]!.uri.startsWith('file:///data/app/files/gguf-models/')).toBe(true);
    expect(missing).toEqual([
      { id: 'custom:3', uri: 'file:///data/app/cache/DocumentPicker/gone.gguf' },
    ]);
    // The already-persistent entry is untouched.
    expect(fsMock.copyAsync).toHaveBeenCalledTimes(1);
  });

  it('leaves failed moves in place for the next mount', async () => {
    fsMock.copyAsync.mockRejectedValue(new Error('no space'));
    const { moved, missing } = await migrateCachedCustomModels([
      { id: 'custom:1', uri: 'file:///data/app/cache/DocumentPicker/a.gguf' },
    ]);
    expect(moved).toEqual([]);
    expect(missing).toEqual([]);
  });
});

describe('deleteGgufFile', () => {
  it('removes owned weights but never arbitrary paths', async () => {
    await deleteGgufFile('file:///data/app/files/gguf-models/x.gguf');
    expect(fsMock.deleteAsync).toHaveBeenCalledTimes(1);
    await deleteGgufFile('file:///sdcard/Download/precious.gguf');
    expect(fsMock.deleteAsync).toHaveBeenCalledTimes(1);
  });
});
