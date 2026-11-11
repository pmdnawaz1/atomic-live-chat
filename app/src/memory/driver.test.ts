import { describe, expect, it } from '@jest/globals';
import { firstRow, toBytes } from './driver';

describe('toBytes', () => {
  it('accepts every binary shape drivers return', () => {
    expect([...toBytes(new Uint8Array([1, 2, 3]))]).toEqual([1, 2, 3]);
    expect([...toBytes(new Uint8Array([1, 2, 3]).buffer)]).toEqual([1, 2, 3]);
    expect([...toBytes([1, 2, 3])]).toEqual([1, 2, 3]);
    const view = new DataView(new Uint8Array([4, 5]).buffer);
    expect([...toBytes(view)]).toEqual([4, 5]);
    // better-sqlite3 hands back Buffers (a Uint8Array subclass).
    const Buf = (globalThis as Record<string, any>).Buffer;
    expect([...toBytes(Buf.from([7, 8]))]).toEqual([7, 8]);
  });

  it('still rejects genuinely non-binary values', () => {
    expect(() => toBytes('nope')).toThrow(/BLOB/);
    expect(() => toBytes(null)).toThrow(/BLOB/);
    expect(() => toBytes(42)).toThrow(/BLOB/);
  });

  it('returns a copy, never the driver buffer itself', () => {
    const src = new Uint8Array([1]);
    const out = toBytes(src);
    expect(out).not.toBe(src);
    expect(out.buffer).not.toBe(src.buffer);
  });
});

describe('firstRow', () => {
  it('returns undefined for empty results', () => {
    expect(firstRow([])).toBeUndefined();
    expect(firstRow([{ a: 1 }])).toEqual({ a: 1 });
  });
});
