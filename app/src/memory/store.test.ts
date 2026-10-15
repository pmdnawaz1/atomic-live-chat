import { describe, expect, it } from '@jest/globals';
import { openTestDriver } from './__testutil__/betterSqlite3Driver';
import { MemoryDb, buildFtsMatch } from './store';
import { MAX_EMBED_CACHE_ROWS } from './sql';
import { estimateTokens } from './tokens';
import { normalize } from './vectors';
import { FIXTURE_CHATS } from './fixtures';

function openDb(dim = 8): MemoryDb {
  const db = new MemoryDb(openTestDriver(), { vectorDim: dim });
  db.init();
  return db;
}

/** One-hot-ish deterministic vectors for ranking tests. */
function v(dim: number, ...hot: number[]): Float32Array {
  const vec = new Float32Array(dim);
  for (const i of hot) vec[i % dim] = 1;
  return normalize(vec);
}

describe('MemoryDb init', () => {
  it('is idempotent and falls back without vec0', () => {
    const db = openDb();
    db.init();
    expect(db.vecAvailable).toBe(false); // better-sqlite3 has no vec0, like stock device builds
    expect(db.vectorDim).toBe(8);
    db.close();
  });
});

describe('Phase 0 pass test: chats replay from the log', () => {
  it('has the full 30-chat set', () => {
    expect(FIXTURE_CHATS).toHaveLength(30);
    expect(FIXTURE_CHATS[29]!.turns.length).toBeGreaterThan(50);
  });

  it('replays every chat byte-identical', () => {
    const db = openDb();
    for (const c of FIXTURE_CHATS) {
      c.turns.forEach((t, i) => {
        db.logMessage(c.id, t.role, t.content, estimateTokens(t.content), 1_700_000_000_000 + i);
      });
    }
    for (const c of FIXTURE_CHATS) {
      const rows = db.replay(c.id);
      expect(rows.map((r) => [r.role, r.content])).toEqual(c.turns.map((t) => [t.role, t.content]));
      expect(db.messageCount(c.id)).toBe(c.turns.length);
    }
    db.close();
  });

  it('returns recent turns oldest-first within the limit', () => {
    const db = openDb();
    const c = FIXTURE_CHATS[0]!;
    c.turns.forEach((t, i) => db.logMessage(c.id, t.role, t.content, 1, i));
    expect(db.recentTurns(c.id, 2).map((r) => r.content)).toEqual([
      c.turns[1]!.content,
      c.turns[2]!.content,
    ]);
    db.close();
  });

  it('deletes a session with its summary', () => {
    const db = openDb();
    db.logMessage('s', 'user', 'hi', 1);
    db.saveSummary('s', 'greeting', 1);
    db.deleteSession('s');
    expect(db.replay('s')).toEqual([]);
    expect(db.getSummary('s')).toBeUndefined();
    db.close();
  });
});

describe('summaries', () => {
  it('round-trips and replaces on resave', () => {
    const db = openDb();
    expect(db.getSummary('nope')).toBeUndefined();
    db.saveSummary('s', 'first', 4);
    db.saveSummary('s', 'second', 9);
    expect(db.getSummary('s')).toMatchObject({ text: 'second', covers_upto_msg: 9 });
    db.close();
  });
});

describe('facts', () => {
  it('upserts replace old values instead of piling up', () => {
    const db = openDb();
    db.upsertFact('reply language', 'English', null, 100);
    db.upsertFact('reply language', 'Hindi', null, 200);
    expect(db.getFact('reply language')).toMatchObject({ value: 'Hindi', updated: 200 });
    expect(db.factCount()).toBe(1);
    db.close();
  });

  it('lists, searches and deletes', () => {
    const db = openDb();
    db.upsertFact('diet', 'vegetarian', 3, 100);
    db.upsertFact('dog name', 'Bruno', 5, 100);
    expect(db.listFacts().map((f) => f.key)).toEqual(['diet', 'dog name']);
    expect(db.searchFacts('bruno').map((f) => f.key)).toEqual(['dog name']);
    expect(db.searchFacts('100%_').map((f) => f.key)).toEqual([]); // LIKE metachars escaped
    expect(db.deleteFact('diet')).toBe(true);
    expect(db.deleteFact('diet')).toBe(false);
    db.close();
  });
});

describe('chunks and keyword search', () => {
  it('finds the answer-bearing chunk and forgets deleted ones', () => {
    const db = openDb();
    const a = db.addChunk('memory', 'The Eiffel Tower is 330 metres tall.', null, 100);
    db.addChunk('memory', 'Pasta is best cooked al dente.', null, 200);
    expect(db.ftsSearch('How tall is the Eiffel Tower?', 5)).toEqual([a]);
    expect(db.chunkCount()).toBe(2);
    db.deleteChunk(a);
    expect(db.ftsSearch('Eiffel Tower', 5)).toEqual([]);
    db.close();
  });

  it('returns no MATCH expression for stopword-only queries', () => {
    expect(buildFtsMatch('what is the?')).toBeNull();
    const db = openDb();
    db.addChunk('memory', 'something real', null, 100);
    expect(db.ftsSearch('what is the?', 5)).toEqual([]);
    db.close();
  });

  it('prunes oldest-first past the cap', () => {
    const db = new MemoryDb(openTestDriver(), { vectorDim: 8, maxChunks: 3 });
    db.init();
    const words = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];
    const ids = words.map((w, i) => db.addChunk('memory', `signal word ${w}`, null, i + 1));
    expect(db.pruneChunks()).toBe(2);
    expect(db.getChunk(ids[0]!)).toBeUndefined();
    expect(db.getChunk(ids[4]!)).toBeDefined();
    expect(db.ftsSearch('alpha', 5)).toEqual([]);
    expect(db.ftsSearch('echo', 5)).toEqual([ids[4]!]);
    db.close();
  });
});

describe('vector search (fallback path)', () => {
  it('ranks the closest vector first', () => {
    const db = openDb(8);
    const near = db.addChunk('memory', 'near vector', null, 100);
    const far = db.addChunk('memory', 'far vector', null, 100);
    db.setChunkEmbedding(near, v(8, 0, 1));
    db.setChunkEmbedding(far, v(8, 6, 7));
    expect(db.vectorSearch(v(8, 0), 5)).toEqual([near, far]);
    db.close();
  });

  it('rejects wrong-width vectors', () => {
    const db = openDb(8);
    const id = db.addChunk('memory', 'x', null, 100);
    expect(() => db.setChunkEmbedding(id, new Float32Array(4))).toThrow(/8-dim/);
    db.close();
  });
});

describe('hybrid recall', () => {
  it('finds by keywords alone and vectors alone', () => {
    const db = openDb(8);
    const kw = db.addChunk('memory', 'grandmother village Pileru', null, 100);
    const vv = db.addChunk('memory', 'unrelated words here', null, 100);
    db.setChunkEmbedding(kw, v(8, 5));
    db.setChunkEmbedding(vv, v(8, 0));
    expect(db.recall({ text: 'grandmother village', limit: 2 })[0]!.id).toBe(kw);
    expect(db.recall({ text: 'zzz qqq', vec: v(8, 0), limit: 2 })[0]!.id).toBe(vv);
    expect(db.recall({ text: 'zzz qqq', limit: 2 })).toEqual([]);
    db.close();
  });

  it('boosts recent chunks and filters by kind', () => {
    const db = openDb(8);
    db.addChunk('web', 'shared words old', null, 100);
    const fresh = db.addChunk('memory', 'shared words new', null, 1_700_000_000_000);
    const hits = db.recall({ text: 'shared words', limit: 2, now: 1_700_000_000_000 });
    expect(hits[0]!.id).toBe(fresh);
    expect(
      db.recall({ text: 'shared words', kinds: ['web'], limit: 2 }).map((h) => h.kind)
    ).toEqual(['web']);
    db.close();
  });
});

describe('search cache', () => {
  it('hits, expires, serves stale, and prunes', () => {
    const db = openDb();
    db.putSearchCache('h', 'gold price', '{"r":[]}', 60, 1000);
    expect(db.getSearchCache('h', 61_000)?.results_json).toBe('{"r":[]}');
    expect(db.getSearchCache('h', 61_001)).toBeUndefined(); // expired
    expect(db.getStaleSearchCache('h')?.query).toBe('gold price');
    db.putSearchCache('h', 'gold price', '{"r":[1]}', 60, 2000); // upsert replaces
    expect(db.getSearchCache('h', 62_000)?.results_json).toBe('{"r":[1]}');
    expect(db.pruneSearchCache(1_000_000)).toBe(1);
    expect(db.getStaleSearchCache('h')).toBeUndefined();
    db.close();
  });
});

describe('embedding cache', () => {
  it('round-trips floats and evicts least-recently-used', () => {
    const db = openDb(4);
    db.putEmbedding('a', new Float32Array([1, 2, 3, 4]), 100);
    expect([...db.getEmbedding('a', 200)!]).toEqual([1, 2, 3, 4]);
    expect(db.getEmbedding('missing')).toBeUndefined();
    for (let i = 0; i < MAX_EMBED_CACHE_ROWS; i++) {
      db.putEmbedding(`k${i}`, new Float32Array([i, 0, 0, 0]), 300 + i);
    }
    // 'a' was used at t=200, older than every k-row → evicted.
    expect(db.embedCacheSize()).toBe(MAX_EMBED_CACHE_ROWS);
    expect(db.getEmbedding('a')).toBeUndefined();
    expect(db.getEmbedding('k0')).toBeDefined();
    db.close();
  });
});

describe('stats and cache clearing', () => {
  it('counts rows and clears the web cache', () => {
    const db = openDb();
    db.logMessage('s', 'user', 'hi', 1, 100);
    db.addChunk('memory', 'something memorable', null, 100);
    db.upsertFact('k', 'v', null, 100);
    db.putSearchCache('h', 'q', '[]', 60, 100);
    expect(db.stats()).toMatchObject({ messages: 1, chunks: 1, facts: 1, searchCache: 1 });
    expect(db.clearSearchCache()).toBe(1);
    expect(db.stats().searchCache).toBe(0);
    db.close();
  });
});

describe('semantic cache', () => {
  it('matches near-duplicate questions above threshold only', () => {
    const db = openDb(8);
    db.putSemanticReply({
      qhash: 'h',
      query: 'capital of France?',
      intent: 'chat',
      embedding: v(8, 0, 1),
      reply: 'Paris',
      now: 1000,
    });
    expect(db.findSemanticReply(v(8, 0, 1), 0.95, 60, 2000)?.reply).toBe('Paris');
    expect(db.findSemanticReply(v(8, 6, 7), 0.95, 60, 2000)).toBeUndefined();
    expect(db.findSemanticReply(v(8, 0, 1), 0.95, 60, 1_000_000)).toBeUndefined(); // expired
    db.close();
  });
});
