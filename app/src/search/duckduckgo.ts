import { fetchWithTimeout, isAbortError } from './fetchWithTimeout';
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
  // First, try extracting results block by block to ensure title, URL, and
  // snippet match up. Split on result-block opens so one segment holds one
  // result's fields together. (A lazy match to the first closing tag
  // truncated blocks with nested divs before their snippet.) The class token
  // must be a whole word so inner result__body/result__extras divs don't
  // split mid-block.
  const segments = html
    .split(
      /<(?:div|tr|li|article)[^>]*class="[^"]*(?:\bresult\b|links_main|web-result)[^"]*"[^>]*>/gi
    )
    .slice(1);
  const blockTitles: SearchResult[] = [];

  for (const blockHtml of segments) {
    // Prefer the result__a title anchor: a generic first-href lets icon or
    // favicon anchors win and yields wrong title/URL pairs.
    const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let link: { url: string; title: string } | null = null;
    let anchor: RegExpExecArray | null;
    while ((anchor = anchorRe.exec(blockHtml)) !== null) {
      const href = /href="([^"]+)"/i.exec(anchor[1]!)?.[1];
      const titleText = stripTags(anchor[2]!);
      if (!href || !titleText) continue;
      const candidate = { url: resolveRedirectUrl(href), title: titleText };
      if (/\bresult__a\b/.test(anchor[1]!)) {
        link = candidate;
        break;
      }
      link ??= candidate;
    }
    if (!link) continue;
    const { url, title } = link;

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

  // Pair by document position: each title takes the first snippet after it
  // (before the next title), so one missing snippet can't shift every later
  // pairing the way positional titles[i]/snippets[i] did.
  const titles: { url: string; title: string; index: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = titleRe.exec(html)) !== null) {
    titles.push({ url: resolveRedirectUrl(m[1]!), title: stripTags(m[2]!), index: m.index });
  }

  const snippets: { text: string; index: number }[] = [];
  while ((m = snippetRe.exec(html)) !== null) {
    snippets.push({ text: stripTags(m[1]!), index: m.index });
  }

  return titles
    .map((t, i) => {
      const nextTitle = titles[i + 1]?.index ?? Number.POSITIVE_INFINITY;
      const snippet = snippets.find((s) => s.index > t.index && s.index < nextTitle)?.text ?? '';
      return { title: t.title, url: t.url, snippet };
    })
    .filter((r) => r.title && r.url)
    .slice(0, 8);
}

async function searchDuckDuckGo(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const response = await fetchWithTimeout(`${ENDPOINT}?q=${encodeURIComponent(query)}`, {
    method: 'GET',
    signal,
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

/** Minimum query-term share for a result set to count as answering the query. */
const MIN_RELEVANCE = 0.6;

/**
 * DuckDuckGo first; Bing when DuckDuckGo blocks (it rate-limits after a few
 * quick searches) or finds nothing. Keyless either way.
 */
async function search(
  query: string,
  _apiKey?: string,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  let ddg: SearchResult[] = [];
  try {
    ddg = await searchDuckDuckGo(query, signal);
  } catch (e) {
    if (isAbortError(e)) throw e;
    // blocked or down — Bing below
  }
  const ddgScore = resultRelevance(query, ddg);
  if (ddg.length > 0 && ddgScore >= MIN_RELEVANCE) return ddg;

  // Nothing, or results for the wrong query (DuckDuckGo half rate-limited
  // answers 200 with results for a fragment of it): ask Bing and keep
  // whichever set actually matches the question. A set below the bar is
  // never returned, even when it outscores the other low set.
  try {
    const bing = await searchBing(query, signal);
    const bingScore = resultRelevance(query, bing);
    if (bing.length > 0 && bingScore >= MIN_RELEVANCE && bingScore >= ddgScore) return bing;
    if (ddgScore >= MIN_RELEVANCE) return ddg;
    return [];
  } catch (e) {
    if (isAbortError(e)) throw e;
    if (ddg.length === 0 || ddgScore < MIN_RELEVANCE) throw e;
    return ddg;
  }
}

export const duckDuckGoProvider: SearchProvider = {
  id: 'duckduckgo',
  label: 'DuckDuckGo (no key needed)',
  requiresApiKey: false,
  search,
};
