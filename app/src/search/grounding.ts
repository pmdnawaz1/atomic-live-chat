import { SearchResult } from '../types';
import { SEARCH_PROVIDERS } from './index';
import { fetchPageText } from './readability';
import { SearchProviderId } from '../types';

const FRESHNESS_KEYWORDS = [
  'today',
  'yesterday',
  'this week',
  'latest',
  'newest',
  'current',
  'currently',
  'now',
  'recent',
  'update',
  'news',
  'price',
  'stock',
  'score',
  'weather',
  'release',
  'version',
  'election',
  '202', // catches years like 2026, 2027, ... written into the query
];

/** Cheap heuristic: does this question likely need data newer than any local model's training? */
export function needsLiveGrounding(query: string): boolean {
  const q = query.toLowerCase();
  return FRESHNESS_KEYWORDS.some((k) => q.includes(k));
}

export interface GroundingContext {
  results: SearchResult[];
  contextBlock: string;
}

/**
 * Runs a live web search + light page-fetch, straight from the device, and
 * assembles a context block + citation list to feed the local LLM.
 */
export async function buildGroundingContext(
  query: string,
  providerId: SearchProviderId,
  apiKey?: string,
  pagesToFetch = 3
): Promise<GroundingContext> {
  const provider = SEARCH_PROVIDERS[providerId];
  const results = await provider.search(query, apiKey);

  const top = results.slice(0, pagesToFetch);
  const bodies = await Promise.all(
    top.map(async (r) => {
      try {
        return await fetchPageText(r.url, 1500);
      } catch {
        return r.snippet;
      }
    })
  );

  const contextBlock = top
    .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${bodies[i] || r.snippet}`)
    .join('\n\n');

  return { results, contextBlock };
}
