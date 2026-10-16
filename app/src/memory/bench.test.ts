import { describe, expect, it } from '@jest/globals';
import { MemoryDb } from './store';
import { openTestDriver } from './__testutil__/betterSqlite3Driver';
import { buildContext, slotBudgets } from './context';
import { HashEmbedder } from './embed';
import { classifyIntent, rewriteFollowUp, HistoryTurn } from './rewrite';

describe('Performance & Efficiency Benchmarks', () => {
  async function createPopulatedDb(chunkCount = 1000): Promise<MemoryDb> {
    const db = new MemoryDb(openTestDriver());
    db.init();
    const embedder = new HashEmbedder();
    const now = Date.now();

    for (let i = 0; i < chunkCount; i++) {
      const text = `Chunk ${i}: User discussed topic ${i % 20} regarding ${
        i % 2 === 0 ? 'health and wellness' : 'philosophy and logic'
      } with details on item ${i}.`;
      const id = db.addChunk('turn', text, i, now - (chunkCount - i) * 1000);
      const [vec] = await embedder.embed([text]);
      db.setChunkEmbedding(id, vec!);
    }
    return db;
  }

  it('measures hybrid recall latency over 1,000+ vector chunks (< 50ms)', async () => {
    const db = await createPopulatedDb(1000);
    const embedder = new HashEmbedder();
    const query = 'health and wellness logic';
    const [vec] = await embedder.embed([query]);

    const start = performance.now();
    const recalled = db.recall({ text: query, vec, limit: 10 });
    const durationMs = performance.now() - start;

    console.log(`[BENCHMARK] Hybrid recall over 1,000 chunks took ${durationMs.toFixed(2)}ms`);
    expect(recalled.length).toBeGreaterThan(0);
    expect(durationMs).toBeLessThan(50);
    db.close();
  });

  it('measures context assembly speed over 50 history turns (< 10ms)', () => {
    const turns = Array.from({ length: 50 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `Message ${i}: This is simulated conversation turn ${i} containing text to estimate context token budgeting.`,
    }));
    const facts = Array.from({ length: 20 }, (_, i) => `Pinned fact ${i}: Preference item ${i}`);
    const memories = Array.from(
      { length: 15 },
      (_, i) => `Recalled chunk ${i}: Historical memory item ${i}`
    );

    const start = performance.now();
    const result = buildContext({
      contextTokens: 4096,
      systemPrompt: 'You are a helpful smart AI assistant.',
      pinnedFacts: facts,
      recentTurns: turns,
      summary: 'Summary of earlier conversation history up to turn 30.',
      memories,
      webBlock: 'Web result [1]: Latest information fetched from live search.',
    });
    const durationMs = performance.now() - start;

    console.log(`[BENCHMARK] Context assembly over 50 turns took ${durationMs.toFixed(2)}ms`);
    expect(result.totalTokens).toBeLessThanOrEqual(slotBudgets(4096).cap);
    expect(durationMs).toBeLessThan(10);
  });

  it('measures query rewrite and classification throughput over 50 inputs (< 5ms per call)', () => {
    const history: HistoryTurn[] = [
      { role: 'user', content: 'What is the price of gold?' },
      { role: 'assistant', content: 'Gold is currently trading around $2,400 per ounce.' },
    ];
    const inputs = [
      'What about silver?',
      'How about the price in Euros?',
      'Show me the latest news on it',
      'Fixed the grammar in my sentence',
      'What is the meaning of life?',
    ];

    const start = performance.now();
    let totalRewrites = 0;
    for (let i = 0; i < 10; i++) {
      for (const text of inputs) {
        const { query, rewritten } = rewriteFollowUp(text, history);
        const intent = classifyIntent({
          original: text,
          rewritten: query,
          topicContext: rewritten ? 'gold' : '',
        });
        if (intent) totalRewrites++;
      }
    }
    const durationMs = performance.now() - start;
    const avgPerCall = durationMs / 50;

    console.log(
      `[BENCHMARK] 50 query rewrites & classifications took ${durationMs.toFixed(2)}ms (avg ${avgPerCall.toFixed(2)}ms/call)`
    );
    expect(totalRewrites).toBe(50);
    expect(avgPerCall).toBeLessThan(5);
  });
});
