import { describe, expect, it } from '@jest/globals';
import { openTestDriver } from './__testutil__/betterSqlite3Driver';
import { MemoryDb } from './store';
import {
  LONG_TTL_S,
  MEDIUM_TTL_S,
  OfflineNoCacheError,
  SHORT_TTL_S,
  cachedProviderSearch,
  isTimeSensitive,
  ttlForQuery,
} from './caches';
import { HashEmbedder, cachedEmbed, cachedEmbedMany, createEmbedder, embedCacheKey } from './embed';
import { searchKey } from './hash';
import { cosineSim } from './vectors';
import { SearchResult } from '../types';

function openDb(): MemoryDb {
  const db = new MemoryDb(openTestDriver(), { vectorDim: 256 });
  db.init();
  return db;
}

const RESULTS: SearchResult[] = [
  { title: 'Gold price', url: 'https://x.test/gold', snippet: '$2,400/oz' },
];

describe('ttlForQuery', () => {
  it('gives minutes to news-like queries, days to stable facts', () => {
    expect(ttlForQuery('web_search', 'gold price today')).toBe(SHORT_TTL_S);
    expect(ttlForQuery('web_search', 'latest cricket score')).toBe(SHORT_TTL_S);
    expect(ttlForQuery('web_search', 'weather in Delhi tomorrow')).toBe(SHORT_TTL_S);
    expect(ttlForQuery('web_search', 'React Native 0.81 changelog')).toBe(MEDIUM_TTL_S);
    expect(ttlForQuery('web_search', 'capital of France')).toBe(LONG_TTL_S);
    expect(ttlForQuery('chat', 'capital of France')).toBe(LONG_TTL_S);
  });

  it('detects time-sensitive queries for the semantic-cache ban', () => {
    for (const q of ['news today', 'stock price of Apple', 'election results', 'weather now']) {
      expect(isTimeSensitive(q)).toBe(true);
    }
    for (const q of ['what did Camus mean', 'reverse a string in Python', 'I know kung fu']) {
      expect(isTimeSensitive(q)).toBe(false);
    }
  });
});

describe('cachedProviderSearch', () => {
  it('serves a repeat query without network (Phase-2 pass test)', async () => {
    const db = openDb();
    let calls = 0;
    const search = async () => {
      calls += 1;
      return RESULTS;
    };
    const first = await cachedProviderSearch({
      db,
      query: 'Gold Price',
      intent: 'web_search',
      search,
    });
    expect(first).toMatchObject({ cached: false, stale: false });
    // Same query, different casing/spacing → same normalized key → cache hit.
    const second = await cachedProviderSearch({
      db,
      query: 'gold  price',
      intent: 'web_search',
      search,
    });
    expect(second).toMatchObject({ cached: true, stale: false, fetchedAt: first.fetchedAt });
    expect(second.results).toEqual(RESULTS);
    expect(calls).toBe(1);
    db.close();
  });

  it('refetches after TTL expiry', async () => {
    const db = openDb();
    let calls = 0;
    const search = async () => {
      calls += 1;
      return RESULTS;
    };
    await cachedProviderSearch({ db, query: 'news today', intent: 'web_search', search, now: 0 });
    await cachedProviderSearch({
      db,
      query: 'news today',
      intent: 'web_search',
      search,
      now: (SHORT_TTL_S + 1) * 1000,
    });
    expect(calls).toBe(2);
    db.close();
  });

  it('serves stale results offline and labels them', async () => {
    const db = openDb();
    await cachedProviderSearch({
      db,
      query: 'news today',
      intent: 'web_search',
      search: async () => RESULTS,
      now: 0,
    });
    const stale = await cachedProviderSearch({
      db,
      query: 'news today',
      intent: 'web_search',
      search: async () => {
        throw new Error('must not be called offline');
      },
      offline: true,
      now: (SHORT_TTL_S + 1) * 1000,
    });
    expect(stale).toMatchObject({ cached: true, stale: true });
    expect(stale.results).toEqual(RESULTS);
    db.close();
  });

  it('throws offline with nothing cached, and serves stale on network failure', async () => {
    const db = openDb();
    await expect(
      cachedProviderSearch({
        db,
        query: 'never searched',
        intent: 'web_search',
        search: async () => RESULTS,
        offline: true,
      })
    ).rejects.toBeInstanceOf(OfflineNoCacheError);

    await cachedProviderSearch({
      db,
      query: 'q',
      intent: 'chat',
      search: async () => RESULTS,
      now: 0,
    });
    const fallback = await cachedProviderSearch({
      db,
      query: 'q',
      intent: 'chat',
      search: async () => {
        throw new Error('network down');
      },
      now: (LONG_TTL_S + 1) * 1000,
    });
    expect(fallback).toMatchObject({ cached: true, stale: true });
    db.close();
  });

  it('evicts a corrupt fresh row and refetches', async () => {
    const db = openDb();
    db.putSearchCache(searchKey('q'), 'q', 'not-json{{{', LONG_TTL_S, 1000);
    let calls = 0;
    const out = await cachedProviderSearch({
      db,
      query: 'q',
      intent: 'chat',
      search: async () => {
        calls += 1;
        return RESULTS;
      },
      now: 2000,
    });
    expect(calls).toBe(1);
    expect(out).toMatchObject({ cached: false, stale: false });
    expect(out.results).toEqual(RESULTS);
    db.close();
  });

  it('treats corrupt stale rows as a miss', async () => {
    const db = openDb();
    db.putSearchCache(searchKey('offline q'), 'offline q', '{"a":1}', SHORT_TTL_S, 0);
    db.putSearchCache(searchKey('net q'), 'net q', 'not-json{{{', SHORT_TTL_S, 0);
    const after = (SHORT_TTL_S + 1) * 1000;
    await expect(
      cachedProviderSearch({
        db,
        query: 'offline q',
        intent: 'web_search',
        search: async () => RESULTS,
        offline: true,
        now: after,
      })
    ).rejects.toBeInstanceOf(OfflineNoCacheError);
    await expect(
      cachedProviderSearch({
        db,
        query: 'net q',
        intent: 'web_search',
        search: async () => {
          throw new Error('network down');
        },
        now: after,
      })
    ).rejects.toThrow('network down');
    db.close();
  });
});

describe('HashEmbedder', () => {
  it('is deterministic, normalized, and exact on identical texts', async () => {
    const embedder = createEmbedder(64);
    expect(embedder.dim).toBe(64);
    const [a, b, c] = await embedder.embed([
      'gold price today',
      'gold price today',
      'Camus absurd',
    ]);
    expect(cosineSim(a!, b!)).toBeCloseTo(1, 5);
    expect(cosineSim(a!, a!)).toBeCloseTo(1, 5);
    expect(cosineSim(a!, c!)).toBeLessThan(0.6);
  });
});

describe('cachedEmbed', () => {
  it('embeds once per unique text and namespaces by model', async () => {
    const db = openDb();
    let calls = 0;
    const embedder = new HashEmbedder(256);
    const counting: typeof embedder = {
      name: embedder.name,
      dim: embedder.dim,
      embed: async (texts) => {
        calls += texts.length;
        return embedder.embed(texts);
      },
    };
    const a = await cachedEmbed(db, counting, 'hello world');
    const b = await cachedEmbed(db, counting, 'hello world');
    expect([...a]).toEqual([...b]);
    expect(calls).toBe(1);
    // Same text, different model dim → different key → recomputed.
    await cachedEmbed(db, new HashEmbedder(128), 'hello world');
    expect(embedCacheKey(new HashEmbedder(128), 'hello world')).not.toBe(
      embedCacheKey(new HashEmbedder(256), 'hello world')
    );
    db.close();
  });

  it('batch-embeds only cache misses', async () => {
    const db = openDb();
    const embedder = createEmbedder();
    await cachedEmbed(db, embedder, 'seen before');
    let calls = 0;
    const counting = {
      name: embedder.name,
      dim: embedder.dim,
      embed: async (texts: string[]) => {
        calls += texts.length;
        return embedder.embed(texts);
      },
    };
    const vecs = await cachedEmbedMany(db, counting, ['seen before', 'brand new']);
    expect(vecs).toHaveLength(2);
    expect(calls).toBe(1);
    db.close();
  });
});
