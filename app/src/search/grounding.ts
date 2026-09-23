import { SearchResult } from '../types';
import { SEARCH_PROVIDERS } from './index';
import { fetchPageText } from './readability';
import { SearchProviderId } from '../types';

/**
 * Word-boundary patterns — deliberately NOT substring matching: a plain
 * `includes('now')` also fires on "know", "snow", "nowhere", and `'202'`
 * matches any text containing those digits, silently paying for a web search
 * (latency + context-window cost) on unrelated queries.
 */
const FRESHNESS_PATTERNS: RegExp[] = [
  /\btoday\b/i,
  /\byesterday\b/i,
  /\bthis week\b/i,
  /\blatest\b/i,
  /\bnewest\b/i,
  /\bcurrent\b/i,
  /\bcurrently\b/i,
  /\bnow\b/i,
  /\brecent\b/i,
  /\bupdates?\b/i,
  /\bupdated\b/i,
  /\bnews\b/i,
  /\bprices?\b/i,
  /\bstock\b/i,
  /\bscore\b/i,
  /\bweather\b/i,
  /\breleases?\b/i,
  /\breleased\b/i,
  /\bversion\b/i,
  /\belection\b/i,
  /\b202\d\b/i, // a year like 2026, 2027, ... written into the query
];

/** Cheap heuristic: does this question likely need data newer than any local model's training? */
export function needsLiveGrounding(query: string): boolean {
  return FRESHNESS_PATTERNS.some((re) => re.test(query));
}

export interface GroundingContext {
  results: SearchResult[];
  contextBlock: string;
}

/**
 * Runs a live web search + light page-fetch, straight from the device, and
 * assembles a context block + citation list to feed the local LLM.
 *
 * `totalChars` adapts to the active model's remaining context (see
 * AssistantSession.preparePrompt) instead of the old fixed 1500-chars-per-page
 * cap — pass nothing to keep the previous ~4500-char default.
 */
export async function buildGroundingContext(
  query: string,
  providerId: SearchProviderId,
  apiKey?: string,
  pagesToFetch = 3,
  totalChars = 4500
): Promise<GroundingContext> {
  const provider = SEARCH_PROVIDERS[providerId];
  const results = await provider.search(query, apiKey);

  const top = results.slice(0, pagesToFetch);
  const perPage = Math.max(300, Math.floor(totalChars / Math.max(1, top.length)));
  const bodies = await Promise.all(
    top.map(async (r) => {
      try {
        return await fetchPageText(r.url, perPage);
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
