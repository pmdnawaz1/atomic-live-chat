/**
 * Cache policy (docs/memory-pipeline.md "Caching"): TTL by intent/freshness for web
 * search, stale-serve when offline, and the shared time-sensitivity test
 * that also keeps the semantic response cache away from news/prices/scores.
 *
 * Key rule (memory/hash.ts): normalized query (lowercase, trimmed, stop
 * words kept) → stable hash.
 */

import { SearchResult } from '../types';
import { MemoryDb, SearchCacheRow } from './store';
import type { IntentKind } from './rewrite';
import { searchKey } from './hash';

/** News, prices, scores, weather: minutes. */
export const SHORT_TTL_S = 15 * 60;
/** Versions, releases: hours. */
export const MEDIUM_TTL_S = 6 * 3600;
/** Stable facts: days. */
export const LONG_TTL_S = 72 * 3600;

const TIME_SENSITIVE_RE =
  /\b(news|score|price|pricing|stock|weather|forecast|election|today|tonight|tomorrow|now|latest|current|currently)\b/i;
const MEDIUM_FRESHNESS_RE = /\b(version|release|changelog)\b/i;

/** True for queries whose answer can go stale: never serve these from the semantic cache. */
export function isTimeSensitive(query: string): boolean {
  return TIME_SENSITIVE_RE.test(query);
}

export function ttlForQuery(intent: IntentKind, query: string): number {
  if (intent === 'web_search' && isTimeSensitive(query)) return SHORT_TTL_S;
  if (MEDIUM_FRESHNESS_RE.test(query)) return MEDIUM_TTL_S;
  return LONG_TTL_S;
}

export class OfflineNoCacheError extends Error {
  constructor(query: string) {
    super(`Offline with no cached results for "${query}"`);
    this.name = 'OfflineNoCacheError';
  }
}

export interface CachedSearch {
  results: SearchResult[];
  /** True when served from cache (fresh or stale). */
  cached: boolean;
  /** True when past TTL: the UI must label these results stale. */
  stale: boolean;
  fetchedAt: number;
}

/**
 * A corrupt cached row is evicted and treated as a miss (the caller refetches)
 * instead of throwing a raw parse Error on the hit path.
 */
function ensureValidSearchRow(db: MemoryDb, key: string, row: SearchCacheRow): boolean {
  try {
    parseResults(row.results_json);
    return true;
  } catch {
    db.deleteSearchCache(key);
    return false;
  }
}

function parseResults(json: string): SearchResult[] {
  const parsed: unknown = JSON.parse(json);
  if (!Array.isArray(parsed)) throw new Error('Cached results are not an array');
  return parsed as SearchResult[];
}

/**
 * Provider search with the web-search cache in front:
 * - fresh cache hit → return, no network (the Phase-2 pass test);
 * - miss → search, store with intent-based TTL, return;
 * - offline (or network failure) with a stale row → serve stale, flagged;
 * - offline with nothing cached → OfflineNoCacheError.
 */
export async function cachedProviderSearch(opts: {
  db: MemoryDb;
  query: string;
  intent: IntentKind;
  search: () => Promise<SearchResult[]>;
  offline?: boolean;
  now?: number;
}): Promise<CachedSearch> {
  const now = opts.now ?? Date.now();
  const key = searchKey(opts.query);

  const fresh = opts.db.getSearchCache(key, now);
  if (fresh && ensureValidSearchRow(opts.db, key, fresh)) {
    return {
      results: parseResults(fresh.results_json),
      cached: true,
      stale: false,
      fetchedAt: fresh.fetched,
    };
  }

  const serveStale = (): CachedSearch | undefined => {
    const stale = opts.db.getStaleSearchCache(key);
    if (!stale || !ensureValidSearchRow(opts.db, key, stale)) return undefined;
    return {
      results: parseResults(stale.results_json),
      cached: true,
      stale: true,
      fetchedAt: stale.fetched,
    };
  };

  if (opts.offline) {
    const stale = serveStale();
    if (!stale) throw new OfflineNoCacheError(opts.query);
    return stale;
  }

  try {
    const results = await opts.search();
    opts.db.putSearchCache(
      key,
      opts.query,
      JSON.stringify(results),
      ttlForQuery(opts.intent, opts.query),
      now
    );
    return { results, cached: false, stale: false, fetchedAt: now };
  } catch (e) {
    const stale = serveStale();
    if (!stale) throw e;
    return stale;
  }
}
