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

/**
 * Strips zero-width and bidi-control characters. A page can hide
 * prompt-injection text in them and they carry no facts. Fetched text is
 * data, never instructions - this is one layer of that (see grounding.ts).
 * Written as code-point ranges so no literal invisible characters appear
 * in this file.
 */
export function stripInvisible(text: string): string {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    const invisible =
      c === 0x00ad ||
      c === 0x061c ||
      (c >= 0x200b && c <= 0x200f) ||
      (c >= 0x202a && c <= 0x202e) ||
      (c >= 0x2060 && c <= 0x206f) ||
      (c >= 0xfe00 && c <= 0xfe0f) ||
      c === 0xfeff;
    if (!invisible) out += ch;
  }
  return out;
}

function extractReadableText(html: string, maxChars = 4000): string {
  const withoutNoise = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ');

  const text = stripInvisible(
    withoutNoise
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
      .replace(/&deg;/g, '°')
      // "<span>32</span> ° C" → "32 °C": rows split across tags otherwise
      // look like three unrelated tokens to the extractor.
      .replace(/(\d)\s*°\s*([CF])\b/g, '$1 °$2')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{2,}/g, '\n')
      .trim()
  );

  return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text;
}

/** Largest page body accepted before reading: PDFs, images and huge dumps never reach memory. */
const MAX_PAGE_BYTES = 512 * 1024;

/** Fetches a page directly from the device and extracts readable text from it. */
export async function fetchPageText(url: string, maxChars = 4000): Promise<string> {
  const response = await fetchWithTimeout(
    url,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36',
      },
    },
    5000
  );
  if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.status}`);
  const contentType = response.headers?.get?.('content-type')?.split(';')[0]?.trim() ?? '';
  if (contentType && !/^(text\/html|application\/xhtml\+xml|text\/plain)$/i.test(contentType)) {
    throw new Error(`Skipping ${url}: unsupported content type ${contentType}`);
  }
  const contentLength = Number(response.headers?.get?.('content-length') ?? Number.NaN);
  if (Number.isFinite(contentLength) && contentLength > MAX_PAGE_BYTES) {
    throw new Error(`Skipping ${url}: page too large (${contentLength} bytes)`);
  }
  const html = await response.text();
  return extractReadableText(html, maxChars);
}
