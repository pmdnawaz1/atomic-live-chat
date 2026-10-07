import { fetchWithTimeout } from './fetchWithTimeout';

/**
 * Lightweight "reader mode" extraction: turns a raw HTML page into plain text
 * so it can be dropped into an LLM prompt. This is a pragmatic strip-tags
 * approach, not a full port of Mozilla's Readability algorithm — good enough
 * for grounding a small on-device model, not for a polished reading view.
 */
function safeCodePoint(n: number): string {
  try {
    return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : ' ';
  } catch {
    return ' ';
  }
}

export function extractReadableText(html: string, maxChars = 4000): string {
  const withoutNoise = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ');

  const text = withoutNoise
    .replace(/<\/(p|div|li|h[1-6]|br|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => safeCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => safeCodePoint(parseInt(n, 16)))
    .replace(/&(rsquo|lsquo);/g, "'")
    .replace(/&(rdquo|ldquo);/g, '"')
    .replace(/&(ndash|mdash);/g, '–')
    .replace(/&hellip;/g, '…')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();

  return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text;
}

/** Fetches a page directly from the device and extracts readable text from it. */
export async function fetchPageText(url: string, maxChars = 4000): Promise<string> {
  const response = await fetchWithTimeout(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36',
    },
  }, 5000);
  if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.status}`);
  const html = await response.text();
  return extractReadableText(html, maxChars);
}
