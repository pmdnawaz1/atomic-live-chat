import { describe, expect, it } from '@jest/globals';
import { estimateTokens, truncateToTokens } from './tokens';
import { bytesToFloats, cosineSim, floatsToBytes, normalize, rrfFuse } from './vectors';
import { hashText, normalizeQuery, searchKey } from './hash';

describe('tokens', () => {
  it('estimates ~4 chars per token with a floor of 1', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('a')).toBe(1);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });

  it('truncates at word boundaries with an ellipsis', () => {
    expect(truncateToTokens('hello world foo', 2)).toBe('hello…');
    expect(truncateToTokens('short', 10)).toBe('short');
    expect(truncateToTokens('anything', 0)).toBe('');
  });
});

describe('vectors', () => {
  it('normalizes and scores cosine similarity', () => {
    const a = normalize(new Float32Array([3, 4]));
    expect(a[0]).toBeCloseTo(0.6, 5);
    expect(a[1]).toBeCloseTo(0.8, 5);
    expect(cosineSim(a, a)).toBeCloseTo(1);
    expect(cosineSim(new Float32Array([1, 0]), new Float32Array([0, 1]))).toBe(0);
  });

  it('round-trips float32 bytes', () => {
    const vec = new Float32Array([1.5, -2.25, 0]);
    expect([...bytesToFloats(floatsToBytes(vec))]).toEqual([1.5, -2.25, 0]);
  });

  it('fuses rankings with reciprocal ranks', () => {
    // 'a' is first in one list and second in the other → beats 'b'.
    const fused = rrfFuse([
      ['a', 'b'],
      ['b', 'a'],
    ]);
    expect(fused[0]!.id).toBe('a');
    expect(fused.map((f) => f.id).sort()).toEqual(['a', 'b']);
  });
});

describe('hash', () => {
  it('is stable and distinguishes inputs', () => {
    expect(hashText('gold price')).toBe(hashText('gold price'));
    expect(hashText('gold price')).not.toBe(hashText('gold prices'));
    expect(hashText('x')).toMatch(/^[0-9a-f]{16}$/);
  });

  it('normalizes queries but keeps stop words', () => {
    expect(normalizeQuery('  Gold   Price? ')).toBe('gold price?');
    expect(normalizeQuery('what is the time')).toBe('what is the time');
    expect(searchKey('Gold Price')).toBe(searchKey('gold  price'));
  });
});
