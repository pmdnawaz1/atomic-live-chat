import { describe, expect, it } from '@jest/globals';
import { cachePrefixFor, collectModelFileUrls, collectRemoteUrls, djb2 } from './cachePaths';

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
});
