import { describe, expect, it } from '@jest/globals';
import { bytesToFloats, cosineSim, floatsToBytes, normalize, rrfFuse } from './vectors';

describe('cosineSim', () => {
  it('scores identical normalized vectors ~1.0', () => {
    const a = normalize(new Float32Array([1, 2, 3, 4]));
    expect(cosineSim(a, a)).toBeCloseTo(1, 5);
  });

  it('throws on dim mismatch instead of truncating to bogus scores', () => {
    const a = new Float32Array([1, 0, 0, 0]);
    const b = new Float32Array([1, 0]);
    expect(() => cosineSim(a, b)).toThrow(/dim mismatch/);
    // Truncation used to report these as a perfect match.
    expect(() => cosineSim(b, a)).toThrow(/dim mismatch/);
  });
});

describe('float serialization', () => {
  it('round-trips through bytes', () => {
    const vec = new Float32Array([1.5, -2.25, 0]);
    expect([...bytesToFloats(floatsToBytes(vec))]).toEqual([...vec]);
  });
});

describe('rrfFuse', () => {
  it('ranks ids appearing early in several lists first', () => {
    const fused = rrfFuse([
      ['a', 'b'],
      ['b', 'c'],
    ]);
    expect(fused.map((f) => f.id)).toEqual(['b', 'a', 'c']);
  });
});
