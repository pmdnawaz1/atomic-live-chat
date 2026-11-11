import { fetchWithTimeout } from './fetchWithTimeout';
import { SearchResult } from '../types';

const ENDPOINT = 'https://www.bing.com/search';

function decode(input: string): string {
  return input
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bing's snippet date prefixes: "Sep 10, 2025 · …" / "19 hours ago · …". */
const DATE_PREFIX_RE =
  /^(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}, \d{4}|\d+\s+(?:minute|hour|day|week|month|year)s?\s+ago)\s*·\s*/i;

/** Parses Bing's mobile results page (`<li class="b_algo">` blocks). Exported for tests. */
export function parseBingHtml(html: string): SearchResult[] {
  const results: SearchResult[] = [];
  const blocks = html.split(/<li\b[^>]*class=["'][^"']*\bb_algo\b[^"']*["'][^>]*>/gi).slice(1);
  for (const block of blocks) {
    const headEnd = block.indexOf('</h2>');
    if (headEnd < 0) continue;
    const head = block.slice(0, headEnd + 5);
    const h2Inner = head.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? '';
    // The result URL is the anchor around (or inside) the h2 — never the
    // first https href in the header, where avatar/tracking links live.
    let url = /<a\b[^>]*href="(https?:\/\/[^"]+)"/i.exec(h2Inner)?.[1];
    if (!url) {
      const h2At = head.search(/<h2\b/i);
      const hrefs = [...head.slice(0, h2At).matchAll(/href="(https?:\/\/[^"]+)"/gi)];
      url = hrefs[hrefs.length - 1]?.[1];
    }
    const title = h2Inner;
    if (!url || !title || /bing\.com|microsoft\.com\/.*\/bing/i.test(url)) continue;
    const rawSnippet = block.slice(headEnd).match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '';
    // Strip only a real date prefix — a blind "up to 30 chars before ·"
    // mangled snippets like "Fish & Chips · guide".
    const snippet = decode(rawSnippet).replace(DATE_PREFIX_RE, '');
    results.push({ title: decode(title), url: decode(url), snippet });
  }
  return results.slice(0, 8);
}

/**
 * Keyless Bing scrape, used as a fallback when DuckDuckGo's HTML endpoint
 * answers with its bot check (HTTP 202 "anomaly" page) — which it does after a
 * handful of quick searches. Same privacy shape: device → Bing, no backend.
 */
export async function searchBing(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const response = await fetchWithTimeout(
    `${ENDPOINT}?q=${encodeURIComponent(query)}&setlang=en`,
    {
      signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    },
    7000
  );
  if (!response.ok) throw new Error(`Bing search failed with status ${response.status}`);
  const html = await response.text();
  // A 200 consent/captcha page is not a result page: throw so callers fall
  // back instead of grounding on zero (or wrong) results.
  if (
    /bing\.com\/(consent|challenge)\b/i.test(response.url ?? '') ||
    /<title[^>]*>[^<]*(captcha|consent|unusual traffic|attention required|verify you are human)[^<]*<\/title>/i.test(
      html
    )
  ) {
    throw new Error('Bing consent/captcha challenge');
  }
  return parseBingHtml(html);
}
