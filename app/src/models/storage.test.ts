import { describe, expect, it } from '@jest/globals';
import { collectModelFileUrls } from './storage';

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
