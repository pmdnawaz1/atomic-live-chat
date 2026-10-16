import { fetchWithTimeout } from './fetchWithTimeout';
import { searchBing } from './bing';
import { resultRelevance } from './passages';
import { SearchResult } from '../types';
import { SearchProvider } from './types';

const ENDPOINT = 'https://html.duckduckgo.com/html/';

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .trim();
}

function stripTags(input: string): string {
  return decodeEntities(input.replace(/<[^>]+>/g, ''));
}

/** DuckDuckGo wraps result links in a redirect: `//duckduckgo.com/l/?uddg=<encoded-url>&...`. */
function resolveRedirectUrl(href: string): string {
  const match = href.match(/[?&]uddg=([^&]+)/);
  if (!match) return href.startsWith('//') ? `https:${href}` : href;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return href;
  }
}

/**
 * Keyless, on-device web search using DuckDuckGo's HTML (non-JS) results
 * page, called directly from the phone — no backend of ours in the loop.
 *
 * This is regex-based scraping, not an official API (DuckDuckGo doesn't
 * offer one for web results), so it is inherently more fragile than a paid
 * provider: markup changes or aggressive rate limiting can break it. It's the
 * zero-setup default; users who hit reliability issues can add their own
 * Brave/Tavily key in Settings instead.
 */
export function parseDuckDuckGoHtml(html: string): SearchResult[] {
  // First, try extracting results block by block to ensure title, URL, and snippet match up.
  const blockRe =
    /<(?:div|tr|li|article)[^>]*class="[^"]*(?:result|links_main|web-result)[^"]*"[\s\S]*?<\/(?:div|tr|li|article)>/gi;
  const blockTitles: SearchResult[] = [];

  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = blockRe.exec(html)) !== null) {
    const blockHtml = blockMatch[0];
    const linkMatch =
      /href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(blockHtml) ??
      /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(blockHtml);
    if (!linkMatch) continue;

    const url = resolveRedirectUrl(linkMatch[1]!);
    const title = stripTags(linkMatch[2]!);
    if (!url || !title) continue;

    const snippetMatch =
      /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div|span|p)>/i.exec(blockHtml) ??
      /class="[^"]*snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div|span|p)>/i.exec(blockHtml);
    const snippet = snippetMatch ? stripTags(snippetMatch[1]!) : '';

    blockTitles.push({ title, url, snippet });
  }

  if (blockTitles.length > 0) {
    return blockTitles.slice(0, 8);
  }

  // Fallback for non-standard or flat HTML structures (e.g. minimal unit tests)
  const titleRe = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const snippetRe = /class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|td|div|span|p)>/g;

  const titles: { url: string; title: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = titleRe.exec(html)) !== null) {
    titles.push({ url: resolveRedirectUrl(m[1]!), title: stripTags(m[2]!) });
  }

  const snippets: string[] = [];
  while ((m = snippetRe.exec(html)) !== null) {
    snippets.push(stripTags(m[1]!));
  }

  return titles
    .map((t, i) => ({ title: t.title, url: t.url, snippet: snippets[i] ?? '' }))
    .filter((r) => r.title && r.url)
    .slice(0, 8);
}

async function searchDuckDuckGo(query: string): Promise<SearchResult[]> {
  const response = await fetchWithTimeout(`${ENDPOINT}?q=${encodeURIComponent(query)}`, {
    method: 'GET',
    headers: {
      // A browser-like UA avoids the plain "curl" rate-limit tier.
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36',
    },
  });

  // 202 is DuckDuckGo's bot check ("anomaly" page), not a result page —
  // response.ok is true for it, so it used to parse as zero results.
  if (!response.ok || response.status === 202) {
    throw new Error(`DuckDuckGo search failed with status ${response.status}`);
  }

  const html = await response.text();
  return parseDuckDuckGoHtml(html);
}

/**
 * DuckDuckGo first; Bing when DuckDuckGo blocks (it rate-limits after a few
 * quick searches) or finds nothing. Keyless either way.
 */
async function search(query: string): Promise<SearchResult[]> {
  let ddg: SearchResult[] = [];
  try {
    ddg = await searchDuckDuckGo(query);
  } catch {
    // blocked or down — Bing below
  }
  const ddgScore = resultRelevance(query, ddg);
  if (ddg.length > 0 && ddgScore >= 0.6) return ddg;

  // Nothing, or results for the wrong query (DuckDuckGo half rate-limited
  // answers 200 with results for a fragment of it): ask Bing and keep
  // whichever set actually matches the question.
  try {
    const bing = await searchBing(query);
    if (bing.length > 0 && resultRelevance(query, bing) >= ddgScore) return bing;
  } catch (e) {
    if (ddg.length === 0) throw e;
  }
  return ddg;
}

export const duckDuckGoProvider: SearchProvider = {
  id: 'duckduckgo',
  label: 'DuckDuckGo (no key needed)',
  requiresApiKey: false,
  search,
};
