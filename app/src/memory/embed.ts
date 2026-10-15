/**
 * Text embeddings for hybrid recall and the semantic cache.
 *
 * The plan calls for EmbeddingGemma (308M, 128–768 dims). There is no
 * React Native EmbeddingGemma runtime in this stack today
 * (react-native-executorch exposes chat only), so the pipeline ships with a
 * deterministic hashing embedder behind the `Embedder` interface. The recall
 * path is embedder-agnostic and dim-configurable, so the upgrade is
 * localized: add an EmbeddingGemma GGUF to the model catalog, run it through
 * llama.rn's embedding API, truncate to the configured dim (Matryoshka), and
 * return it from `createEmbedder` — loading it on demand and unloading
 * when idle on phones under 6 GB, since it shares RAM with the LLM.
 * Until then the hashing embedder keeps
 * every pipeline step — including the embedding cache and the
 * near-duplicate semantic cache — fully functional.
 */

import { normalize } from './vectors';
import { DEFAULT_VECTOR_DIM } from './sql';
import { MemoryDb } from './store';
import { hashText } from './hash';

export interface Embedder {
  /** Stable model id. Part of the embedding-cache key so a model swap never reads stale vectors. */
  readonly name: string;
  readonly dim: number;
  embed(texts: string[]): Promise<Float32Array[]>;
}

function trigramHash(s: string, start: number): number {
  let h = 2166136261;
  for (let i = start; i < start + 3 && i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Hashing-trick embedder over character trigrams: deterministic, normalized,
 * identical texts score ~1.0 (float32 rounding). Weak on paraphrase (that is what
 * EmbeddingGemma will fix) but exact and stable, which is what the caches
 * and the FTS-backstopped recall need.
 */
export class HashEmbedder implements Embedder {
  readonly name = 'hash-trigram-v1';
  readonly dim: number;

  constructor(dim = DEFAULT_VECTOR_DIM) {
    this.dim = dim;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((text) => {
      const vec = new Float32Array(this.dim);
      const s = `  ${text.toLowerCase()} `;
      if (s.trim().length === 0) {
        vec[0] = 1;
        return vec;
      }
      for (let i = 0; i < s.length - 2; i++) {
        const h = trigramHash(s, i);
        const idx = h % this.dim;
        vec[idx]! += h & 0x80000000 ? 1 : -1;
      }
      return normalize(vec);
    });
  }
}

export function createEmbedder(dim = DEFAULT_VECTOR_DIM): Embedder {
  return new HashEmbedder(dim);
}

export function embedCacheKey(embedder: Embedder, text: string): string {
  return hashText(`${embedder.name}:${embedder.dim}:${text}`);
}

/**
 * Embeds with the LRU embedding cache in front: repeated chunks (and the
 * repeated queries of a long session) never re-run the model.
 */
export async function cachedEmbed(
  db: MemoryDb,
  embedder: Embedder,
  text: string,
  now?: number
): Promise<Float32Array> {
  const key = embedCacheKey(embedder, text);
  const hit = db.getEmbedding(key, now);
  if (hit && hit.length === embedder.dim) return hit;
  const [vec] = await embedder.embed([text]);
  db.putEmbedding(key, vec!, now);
  return vec!;
}

/** Batch form for write-back: cache hits first, one model call for the rest. */
export async function cachedEmbedMany(
  db: MemoryDb,
  embedder: Embedder,
  texts: string[],
  now?: number
): Promise<Float32Array[]> {
  const keys = texts.map((t) => embedCacheKey(embedder, t));
  const out: (Float32Array | undefined)[] = keys.map((k) => {
    const hit = db.getEmbedding(k, now);
    return hit && hit.length === embedder.dim ? hit : undefined;
  });
  const missing = texts.filter((_, i) => !out[i]);
  if (missing.length > 0) {
    const vecs = await embedder.embed(missing);
    let j = 0;
    for (let i = 0; i < out.length; i++) {
      if (!out[i]) {
        out[i] = vecs[j]!;
        db.putEmbedding(keys[i]!, vecs[j]!, now);
        j += 1;
      }
    }
  }
  return out as Float32Array[];
}
