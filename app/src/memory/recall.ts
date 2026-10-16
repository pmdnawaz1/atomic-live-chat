import { planMultiHopQuery, retrieveGraphEvidence, MultiHopPlan } from './graph';
/**
 * High-level memory recall for the pipeline: embed the standalone query
 * (cached) and run the store's hybrid FTS5+vector fusion. Returns ranked
 * chunk texts ready for the context builder's memory slot.
 */

import { MemoryDb, RecalledChunk } from './store';
import { Embedder, cachedEmbed } from './embed';

export interface RecallOptions {
  query: string;
  limit?: number;
  kinds?: string[];
  now?: number;
}

export async function recallMemories(
  db: MemoryDb,
  embedder: Embedder,
  opts: RecallOptions
): Promise<RecalledChunk[]> {
  if (embedder.dim !== db.vectorDim) {
    throw new Error(`Embedder dim ${embedder.dim} does not match store dim ${db.vectorDim}`);
  }
  const vec = await cachedEmbed(db, embedder, opts.query, opts.now);
  return db.recall({
    text: opts.query,
    vec,
    limit: opts.limit ?? 5,
    kinds: opts.kinds,
    now: opts.now,
  });
}

/** Ranked texts only — the shape `buildContext` wants for its memory slot. */
export async function recallMemoryTexts(
  db: MemoryDb,
  embedder: Embedder,
  opts: RecallOptions
): Promise<string[]> {
  return (await recallMemories(db, embedder, opts)).map((c) => c.text);
}

export interface GraphAugmentedRecallResult {
  chunks: RecalledChunk[];
  plan: MultiHopPlan;
  tripletContext: string[];
}

export async function recallGraphAugmentedMemories(
  db: MemoryDb,
  embedder: Embedder,
  opts: RecallOptions
): Promise<GraphAugmentedRecallResult> {
  if (embedder.dim !== db.vectorDim) {
    throw new Error(`Embedder dim ${embedder.dim} does not match store dim ${db.vectorDim}`);
  }

  const plan = planMultiHopQuery(opts.query);
  const evidence = retrieveGraphEvidence(db, plan, opts.limit ?? 10);
  const vec = await cachedEmbed(db, embedder, opts.query, opts.now);

  const baseChunks = db.recall({
    text: opts.query,
    vec,
    limit: opts.limit ?? 5,
    kinds: opts.kinds,
    now: opts.now,
  });

  const tripletContext = evidence.triplets.map(
    (t) => `(${t.subject}) - [${t.predicate}] -> (${t.object})`
  );

  return {
    chunks: baseChunks,
    plan,
    tripletContext,
  };
}
