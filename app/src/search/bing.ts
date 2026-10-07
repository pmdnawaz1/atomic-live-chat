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

/** Parses Bing's mobile results page (`<li class="b_algo">` blocks). Exported for tests. */
export function parseBingHtml(html: string): SearchResult[] {
  const results: SearchResult[] = [];
  for (const block of html.split('<li class="b_algo').slice(1)) {
    const headEnd = block.indexOf('</h2>');
    if (headEnd < 0) continue;
    const head = block.slice(0, headEnd + 5);
    const url = head.match(/href="(https?:\/\/[^"]+)"/)?.[1];
    const title = head.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1];
    if (!url || !title || /bing\.com|microsoft\.com\/.*\/bing/i.test(url)) continue;
    const rawSnippet = block.slice(headEnd).match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '';
    // Bing prefixes snippets with a date: "Sep 10, 2025 · …" / "19 hours ago · …".
    const snippet = decode(rawSnippet).replace(/^[^·]{3,30}·\s*/, '');
    results.push({ title: decode(title), url: decode(url), snippet });
  }
  return results.slice(0, 8);
}

/**
 * Keyless Bing scrape, used as a fallback when DuckDuckGo's HTML endpoint
 * answers with its bot check (HTTP 202 "anomaly" page) — which it does after a
 * handful of quick searches. Same privacy shape: device → Bing, no backend.
 */
export async function searchBing(query: string): Promise<SearchResult[]> {
  const response = await fetchWithTimeout(
    `${ENDPOINT}?q=${encodeURIComponent(query)}&setlang=en`,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    },
    7000
  );
  if (!response.ok) throw new Error(`Bing search failed with status ${response.status}`);
  return parseBingHtml(await response.text());
}
