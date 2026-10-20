/**
 * Small vector math for the memory store: cosine similarity on normalized
 * embeddings, float32 BLOB (de)serialization, and reciprocal rank fusion for
 * merging keyword and vector rankings.
 */

export function normalize(vec: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += vec[i]! * vec[i]!;
  if (sum === 0) return vec;
  const inv = 1 / Math.sqrt(sum);
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = vec[i]! * inv;
  return out;
}

/**
 * Cosine similarity. Both vectors must already be normalized, and their
 * widths must match — silently truncating to the shorter one produced bogus
 * near-1.0 scores across embedding widths instead of an error.
 */
export function cosineSim(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) {
    throw new Error(`cosineSim dim mismatch: ${a.length} vs ${b.length}`);
  }
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i]! * b[i]!;
  return dot;
}

/** Little-endian float32 bytes, matching sqlite-vec's expected BLOB layout. */
export function floatsToBytes(vec: Float32Array): Uint8Array {
  return new Uint8Array(vec.buffer, vec.byteOffset, vec.byteLength);
}

export function bytesToFloats(bytes: Uint8Array): Float32Array {
  const copy = new Uint8Array(bytes);
  return new Float32Array(copy.buffer);
}

/**
 * Reciprocal rank fusion: score(id) = Σ 1/(k + rank). `rankedLists` are id
 * arrays ordered best-first. Returns ids ordered best-first with scores.
 */
export function rrfFuse(rankedLists: string[][], k = 60): { id: string; score: number }[] {
  const scores = new Map<string, number>();
  for (const list of rankedLists) {
    for (let rank = 0; rank < list.length; rank++) {
      const id = list[rank]!;
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1));
    }
  }
  return [...scores.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score);
}
