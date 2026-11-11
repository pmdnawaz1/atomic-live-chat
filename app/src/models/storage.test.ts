import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  cacheEntryMatches,
  cachePrefixFor,
  collectModelFileUrls,
  collectRemoteUrls,
  djb2,
} from './cachePaths';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-file-system/legacy', () => ({}));

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    fs: {
      dirs: {
        SDCardDir: '/sdcard/Android/data/app/files',
        DocumentDir: '/data/app/files',
      } as { SDCardDir?: string; DocumentDir: string },
      isDir: jest.fn(),
      ls: jest.fn(),
      unlink: jest.fn(),
    },
  },
}));

import RNBlobUtil from 'react-native-blob-util';
import { deleteModelFiles, deletePartialModelFiles, hasPartialModelFiles } from './storage';

const fsMock = RNBlobUtil.fs as unknown as {
  dirs: { SDCardDir?: string; DocumentDir: string };
  isDir: jest.Mock<() => Promise<boolean>>;
  ls: jest.Mock<() => Promise<string[]>>;
  unlink: jest.Mock<(path: string) => Promise<void>>;
};

describe('collectModelFileUrls', () => {
  it('finds weight urls nested in a catalog config', () => {
    const urls = collectModelFileUrls({
      modelSource: 'https://huggingface.co/org/model/blob/main/model.pte',
      nested: { tokenizer: 'https://example.com/tokenizer.json' },
      unrelated: 42,
    });
    expect(urls).toContain('https://huggingface.co/org/model/blob/main/model.pte');
  });

  it('matches gguf/bin/onnx files and dedupes', () => {
    const urls = collectModelFileUrls({
      a: 'https://example.com/m.gguf',
      b: ['https://example.com/m.gguf', 'https://example.com/w.bin'],
    });
    expect(urls.sort()).toEqual(['https://example.com/m.gguf', 'https://example.com/w.bin']);
  });

  it('returns [] for configs with no file urls', () => {
    expect(collectModelFileUrls({ label: 'local model' })).toEqual([]);
    expect(collectModelFileUrls(null)).toEqual([]);
  });
});

describe('executorch cache layout', () => {
  // Expected values computed with the exact expression from
  // react-native-executorch/lib/module/fetcher/fetcher.js (djb2 + cachePathFor).
  it('hashes like the library', () => {
    expect(djb2('')).toBe(5381);
    expect(djb2('https://huggingface.co/org/m/resolve/main/model.pte')).toBe(4274250925);
  });

  it('derives the cached file prefix from the URL without its query', () => {
    expect(cachePrefixFor('https://huggingface.co/org/m/resolve/main/model.pte?download=1')).toBe(
      '4274250925_model.pte'
    );
  });

  it('collects every remote URL, including tokenizer files', () => {
    expect(
      collectRemoteUrls({
        modelSource: 'https://x.co/a.pte',
        tokenizerSource: 'https://x.co/tokenizer.json',
        local: '/data/user/0/app/files/b.pte',
      }).sort()
    ).toEqual(['https://x.co/a.pte', 'https://x.co/tokenizer.json']);
  });

  it('matches complete files and every partial sibling of a prefix', () => {
    const prefix = cachePrefixFor('https://x.co/a.pte');
    expect(cacheEntryMatches([prefix], prefix)).toBe(true);
    for (const suffix of ['.partial', '.chunk', '.downloading']) {
      expect(cacheEntryMatches([prefix], `${prefix}${suffix}`)).toBe(true);
    }
    expect(cacheEntryMatches([prefix], '999999_other.pte')).toBe(false);
  });
});

describe('model file deletion', () => {
  const config = { modelSource: 'https://x.co/a.pte' };
  const prefix = cachePrefixFor('https://x.co/a.pte');
  const siblingEntries = [
    prefix,
    `${prefix}.partial`,
    `${prefix}.chunk`,
    `${prefix}.downloading`,
    '999999_other.pte',
  ];

  let entries: string[];
  let unlinked: string[];

  beforeEach(() => {
    entries = [...siblingEntries];
    unlinked = [];
    fsMock.dirs.SDCardDir = '/sdcard/Android/data/app/files';
    fsMock.isDir.mockReset().mockResolvedValue(true);
    fsMock.ls.mockReset().mockImplementation(async () => [...entries]);
    fsMock.unlink.mockReset().mockImplementation(async (path: string) => {
      unlinked.push(path);
      entries = entries.filter((e) => !path.endsWith(`/${e}`));
    });
  });

  it('deleteModelFiles removes complete and partial files, leaving other models', async () => {
    expect(await deleteModelFiles(config)).toBe(4);
    expect(entries).toEqual(['999999_other.pte']);
  });

  it('targets the persistent resource dir, not the cache dir', async () => {
    await deleteModelFiles(config);
    expect(unlinked.length).toBeGreaterThan(0);
    for (const path of unlinked) {
      expect(path.startsWith('/sdcard/Android/data/app/files/react-native-executorch/')).toBe(true);
    }
  });

  it('falls back to DocumentDir when external storage is unmounted', async () => {
    fsMock.dirs.SDCardDir = undefined;
    await deleteModelFiles(config);
    expect(unlinked.length).toBeGreaterThan(0);
    for (const path of unlinked) {
      expect(path.startsWith('/data/app/files/react-native-executorch/')).toBe(true);
    }
  });

  it('deletePartialModelFiles removes only in-progress transfers', async () => {
    expect(await deletePartialModelFiles(config)).toBe(3);
    expect(entries.sort()).toEqual([prefix, '999999_other.pte'].sort());
  });

  it('hasPartialModelFiles tracks in-progress transfers', async () => {
    expect(await hasPartialModelFiles(config)).toBe(true);
    await deletePartialModelFiles(config);
    expect(await hasPartialModelFiles(config)).toBe(false);
  });

  it('returns 0 when the resource dir or config has nothing to delete', async () => {
    fsMock.isDir.mockResolvedValue(false);
    expect(await deleteModelFiles(config)).toBe(0);
    fsMock.isDir.mockResolvedValue(true);
    expect(await deleteModelFiles({ label: 'local model' })).toBe(0);
  });
});
