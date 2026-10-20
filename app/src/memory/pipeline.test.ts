import { describe, expect, it, jest } from '@jest/globals';
import { openTestDriver } from './__testutil__/betterSqlite3Driver';
import { MemoryDb } from './store';
import { HashEmbedder, cachedEmbed } from './embed';
import {
  checkSemanticCache,
  maybeRollSummary,
  planTurn,
  storeSemanticReply,
  writeBackTurn,
} from './pipeline';
import { flushWriteBackQueue, pendingWriteBacks, scheduleWriteBack } from './background';

function openDb(dim = 256): MemoryDb {
  const db = new MemoryDb(openTestDriver(), { vectorDim: dim });
  db.init();
  return db;
}

describe('planTurn', () => {
  it('rewrites, classifies, recalls and loads the summary', async () => {
    const db = openDb();
    const embedder = new HashEmbedder();
    db.saveSummary('s', 'talked about phones', 2);
    const id = db.addChunk('turn', 'The iPhone 17 costs Rs 82,900.', null, 100);
    db.setChunkEmbedding(id, await cachedEmbed(db, embedder, 'The iPhone 17 costs Rs 82,900.'));
    const plan = await planTurn({
      text: 'what about its price?',
      history: [{ role: 'user', content: 'Tell me about the iPhone 17' }],
      db,
      embedder,
      sessionId: 's',
    });
    expect(plan).toMatchObject({
      rewritten: 'iphone 17 price',
      didRewrite: true,
      intent: 'web_search',
    });
    expect(plan.summary).toBe('talked about phones');
    expect(plan.memories.some((m) => m.includes('82,900'))).toBe(true);
    db.upsertFact('reply language', 'Hindi', null, 100);
    const withFacts = await planTurn({ text: 'hi', history: [], db, embedder, sessionId: 's' });
    expect(withFacts.facts).toEqual(['reply language: Hindi']);
    db.close();
  });

  it('degrades to classify-only without a db', async () => {
    const plan = await planTurn({
      text: 'What is my name?',
      history: [{ role: 'user', content: 'My name is Sarfaraz' }],
      db: null,
      embedder: new HashEmbedder(),
      sessionId: 's',
    });
    expect(plan).toMatchObject({ intent: 'memory_recall', memories: [] });
    expect(plan.summary).toBeUndefined();
  });

  it('keeps durable facts when graph retrieval throws', async () => {
    const db = openDb();
    const embedder = new HashEmbedder();
    db.upsertFact('reply language', 'Hindi', null, 100);
    const working = db.getGraphNeighborhood;
    db.getGraphNeighborhood = () => {
      throw new Error('graph boom');
    };
    try {
      const plan = await planTurn({ text: 'hi', history: [], db, embedder, sessionId: 's' });
      expect(plan.facts).toEqual(['reply language: Hindi']);
    } finally {
      db.getGraphNeighborhood = working;
    }
    db.close();
  });

  it('asks the LLM classifier only when the rules are unsure', async () => {
    const db = openDb();
    const embedder = new HashEmbedder();
    let calls = 0;
    const llmClassify = async () => {
      calls += 1;
      return 'web_search' as const;
    };
    const unsure = await planTurn({
      text: 'What is the capital of France?',
      history: [],
      db,
      embedder,
      sessionId: 's',
      llmClassify,
    });
    expect(unsure.intent).toBe('web_search');
    expect(calls).toBe(1);
    const sure = await planTurn({
      text: 'What is my name?',
      history: [],
      db,
      embedder,
      sessionId: 's',
      llmClassify,
    });
    expect(sure.intent).toBe('memory_recall');
    expect(calls).toBe(1); // rules were confident: no LLM call
    db.close();
  });

  it('falls back to keyword recall when the embedder width mismatches', async () => {
    const db = openDb();
    db.addChunk('turn', 'The iPhone 17 costs Rs 82,900.', null, 100);
    const plan = await planTurn({
      text: 'iPhone price?',
      history: [],
      db,
      embedder: new HashEmbedder(64),
      sessionId: 's',
    });
    expect(plan.memories.some((m) => m.includes('82,900'))).toBe(true);
    db.close();
  });
});

describe('semantic cache', () => {
  it('reuses a near-duplicate answer and bans time-sensitive queries', async () => {
    const db = openDb();
    const embedder = new HashEmbedder();
    await storeSemanticReply({
      db,
      embedder,
      query: 'What is the capital of France?',
      intent: 'chat',
      reply: 'Paris.',
    });
    const hit = await checkSemanticCache({
      db,
      embedder,
      query: 'What is the capital of France?',
      intent: 'chat',
    });
    expect(hit?.reply).toBe('Paris.');
    expect(hit!.similarity).toBeGreaterThan(0.95);

    // Same question, different words far away → no hit.
    expect(
      await checkSemanticCache({ db, embedder, query: 'How do airplanes fly?', intent: 'chat' })
    ).toBeUndefined();

    // Time-sensitive: never stored, never served.
    await storeSemanticReply({
      db,
      embedder,
      query: 'gold price today',
      intent: 'chat',
      reply: 'x',
    });
    await storeSemanticReply({
      db,
      embedder,
      query: 'stable question',
      intent: 'web_search',
      reply: 'x',
    });
    expect(
      await checkSemanticCache({ db, embedder, query: 'gold price today', intent: 'chat' })
    ).toBeUndefined();
    expect(db.stats().semanticCache).toBe(1);
    db.close();
  });
});

describe('writeBackTurn', () => {
  it('logs, embeds, learns facts and enforces caps', async () => {
    const db = openDb();
    const out = await writeBackTurn({
      db,
      embedder: new HashEmbedder(),
      sessionId: 's',
      userText: 'My name is Sarfaraz',
      assistantText: 'Nice to meet you!',
    });
    expect(db.messageCount('s')).toBe(2);
    expect(db.replay('s')[0]).toMatchObject({ id: out.userMsgId, role: 'user' });
    expect(out.learned).toEqual([{ key: 'name', value: 'Sarfaraz' }]);
    expect(db.getFact('name')?.value).toBe('Sarfaraz');
    expect(db.chunkCount()).toBe(2);
    expect(db.recall({ text: 'what is your name', limit: 1 })).toHaveLength(1);
    // The assistant side is chunked too, so its info stays recallable.
    const assistantHits = db.recall({ text: 'Nice to meet you', limit: 2 });
    expect(assistantHits.some((h) => h.text.includes('Nice to meet you'))).toBe(true);
    expect(out.rolledSummary).toBe(false);
    db.close();
  });

  it('persists only the assistant side for a regenerated reply', async () => {
    const db = openDb();
    const embedder = new HashEmbedder();
    await writeBackTurn({
      db,
      embedder,
      sessionId: 's',
      userText: 'My name is Sarfaraz',
      assistantText: 'Nice to meet you!',
    });
    const out = await writeBackTurn({
      db,
      embedder,
      sessionId: 's',
      userText: 'My name is Sarfaraz',
      assistantText: 'Sarfaraz! Great to meet you!',
      skipUserSide: true,
    });
    expect(out.userMsgId).toBeNull();
    // One assistant row added; no duplicate user rows or user chunks.
    expect(db.messageCount('s')).toBe(3);
    expect(db.replay('s').filter((m) => m.role === 'user')).toHaveLength(1);
    expect(db.chunkCount()).toBe(3);
    expect(db.getFact('name')?.value).toBe('Sarfaraz');
    db.close();
  });

  it('rolls the summary once the window fills', async () => {
    const db = openDb();
    for (let i = 0; i < 22; i++) {
      db.logMessage('s', i % 2 === 0 ? 'user' : 'assistant', `turn ${i} says hello`, 4, 100 + i);
    }
    expect(await maybeRollSummary(db, 's', { windowTurns: 20 })).toBe(true);
    const summary = db.getSummary('s')!;
    expect(summary.covers_upto_msg).toBe(2);
    expect(summary.text).toContain('turn 0');
    // Within the window now: no second roll.
    expect(await maybeRollSummary(db, 's', { windowTurns: 20 })).toBe(false);
    db.close();
  });

  it('prunes messages and graph tables on write-back', async () => {
    const db = openDb();
    const messages = jest.spyOn(db, 'pruneMessages');
    const graph = jest.spyOn(db, 'pruneGraph');
    try {
      await writeBackTurn({
        db,
        embedder: new HashEmbedder(),
        sessionId: 's',
        userText: 'hi',
        assistantText: 'hello',
      });
      expect(messages).toHaveBeenCalledWith('s');
      expect(graph).toHaveBeenCalled();
    } finally {
      messages.mockRestore();
      graph.mockRestore();
    }
    db.close();
  });

  it('uses the injected LLM summarizer when provided', async () => {
    const db = openDb();
    for (let i = 0; i < 5; i++) {
      db.logMessage('s', 'user', `old turn ${i}`, 3, 100 + i);
    }
    await maybeRollSummary(db, 's', {
      windowTurns: 2,
      llmSummarize: async (prompt) => {
        expect(prompt).toContain('old turn 0');
        return 'LLM SUMMARY';
      },
    });
    expect(db.getSummary('s')?.text).toBe('LLM SUMMARY');
    db.close();
  });
});

describe('background queue', () => {
  it('runs scheduled tasks in order and counts failures', async () => {
    const order: number[] = [];
    scheduleWriteBack(async () => {
      order.push(1);
    });
    scheduleWriteBack(async () => {
      order.push(2);
      throw new Error('boom');
    });
    expect(pendingWriteBacks()).toBe(2);
    const res = await flushWriteBackQueue();
    expect(res).toEqual({ ran: 1, errors: 1 });
    expect(order).toEqual([1, 2]);
    expect(pendingWriteBacks()).toBe(0);
    // The scheduled auto-flush finds an empty queue.
    await expect(flushWriteBackQueue()).resolves.toEqual({ ran: 0, errors: 0 });
  });

  it('logs failing tasks instead of hiding them', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      scheduleWriteBack(async () => {
        throw new Error('lost write-back');
      });
      const res = await flushWriteBackQueue();
      expect(res).toEqual({ ran: 0, errors: 1 });
      expect(warn).toHaveBeenCalledWith('[memory] write-back task failed:', expect.any(Error));
    } finally {
      warn.mockRestore();
    }
    expect(pendingWriteBacks()).toBe(0);
  });
});
