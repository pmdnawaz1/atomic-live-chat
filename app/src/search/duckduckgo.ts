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
async function search(query: string): Promise<SearchResult[]> {
  const response = await fetch(`${ENDPOINT}?q=${encodeURIComponent(query)}`, {
    method: 'GET',
    headers: {
      // A browser-like UA avoids the plain "curl" rate-limit tier.
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36',
    },
  });

  if (!response.ok) {
    throw new Error(`DuckDuckGo search failed with status ${response.status}`);
  }

  const html = await response.text();

  const titleRe = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const snippetRe = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;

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

export const duckDuckGoProvider: SearchProvider = {
  id: 'duckduckgo',
  label: 'DuckDuckGo (no key needed)',
  requiresApiKey: false,
  search,
};
