import { describe, expect, it } from '@jest/globals';
import { openTestDriver } from './__testutil__/betterSqlite3Driver';
import { MemoryDb } from './store';
import { HashEmbedder, cachedEmbedMany } from './embed';
import { buildContext } from './context';

/**
 * On-device performance budgets (docs/memory-pipeline.md Phase 5). Ceilings are generous
 * for CI runners — they catch pathological regressions, not fine-grained
 * timing. Real low-end-device numbers still need measuring on hardware (the
 * same scenarios, timed on the weakest supported phone).
 */

async function seedDb(
  chunks: number,
  dim: number
): Promise<{ db: MemoryDb; embedder: HashEmbedder }> {
  const db = new MemoryDb(openTestDriver(), { vectorDim: dim });
  db.init();
  const embedder = new HashEmbedder(dim);
  const texts = Array.from({ length: chunks }, (_, i) => `memory chunk ${i} about topic ${i % 50}`);
  const vecs = await cachedEmbedMany(db, embedder, texts);
  texts.forEach((t, i) => {
    const id = db.addChunk('turn', t, null, 1_700_000_000_000 + i);
    db.setChunkEmbedding(id, vecs[i]!);
  });
  return { db, embedder };
}

describe('performance budgets', () => {
  it('recalls from 1000 chunks within budget', async () => {
    const { db, embedder } = await seedDb(1000, 64);
    const [vec] = await embedder.embed(['topic 7 recall query']);
    const start = Date.now();
    const hits = db.recall({ text: 'topic 7 recall query', vec: vec!, limit: 5 });
    const ms = Date.now() - start;
    console.log(`recall over 1000 chunks: ${ms}ms`);
    expect(hits.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(2000);
    db.close();
  });

  it('builds context for a 50-turn history within budget', () => {
    const recentTurns = Array.from({ length: 50 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `turn ${i} `.repeat(40),
    }));
    const start = Date.now();
    const out = buildContext({
      contextTokens: 4096,
      systemPrompt: 'sys',
      pinnedFacts: ['fact'],
      recentTurns,
      summary: 'sum',
      memories: Array.from({ length: 10 }, (_, i) => `memory ${i}`),
      webBlock: 'web '.repeat(500),
    });
    const ms = Date.now() - start;
    console.log(`context build over 50 turns: ${ms}ms`);
    expect(out.totalTokens).toBeLessThanOrEqual(3496);
    expect(ms).toBeLessThan(500);
  });

  it('batch-embeds 100 texts within budget', async () => {
    const db = new MemoryDb(openTestDriver(), { vectorDim: 256 });
    db.init();
    const embedder = new HashEmbedder(256);
    const texts = Array.from(
      { length: 100 },
      (_, i) => `sample sentence number ${i} for embedding`
    );
    const start = Date.now();
    const vecs = await cachedEmbedMany(db, embedder, texts);
    const ms = Date.now() - start;
    console.log(`batch embed 100 texts: ${ms}ms`);
    expect(vecs).toHaveLength(100);
    expect(ms).toBeLessThan(2000);
    db.close();
  });
});
