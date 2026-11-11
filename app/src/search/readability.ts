import { fetchWithTimeout, isAbortError } from './fetchWithTimeout';
import { probe, probeFail } from '../logging/probes';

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

/** The 0x80–0x9F range of windows-1252 (the degree sign lives at 0xB0, but the smart quotes and dashes live here). */
const CP1252_HIGH = [
  '€',
  '',
  '‚',
  'ƒ',
  '„',
  '…',
  '†',
  '‡',
  'ˆ',
  '‰',
  'Š',
  '‹',
  'Œ',
  '',
  'Ž',
  '',
  '',
  '‘',
  '’',
  '“',
  '”',
  '•',
  '–',
  '—',
  '˜',
  '™',
  'š',
  '›',
  'œ',
  '',
  'ž',
  'Ÿ',
];

/** windows-1252 / latin-1 decoding, for pages that are not UTF-8. */
function decodeWindows1252(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) {
    out += b < 0x80 || b > 0x9f ? String.fromCharCode(b) : (CP1252_HIGH[b - 0x80] ?? '');
  }
  return out;
}

/** UTF-8 decoding that works without a TextDecoder polyfill. */
function decodeUtf8(bytes: Uint8Array): string {
  const Decoder = (
    globalThis as { TextDecoder?: new (enc: string) => { decode(b: Uint8Array): string } }
  ).TextDecoder;
  if (Decoder) {
    try {
      return new Decoder('utf-8').decode(bytes);
    } catch {
      // fall through to the manual decoder
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i]!;
    if (b < 0x80) {
      out += String.fromCharCode(b);
      i += 1;
    } else if (b < 0xe0) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1]! & 0x3f));
      i += 2;
    } else if (b < 0xf0) {
      out += String.fromCharCode(
        ((b & 0x0f) << 12) | ((bytes[i + 1]! & 0x3f) << 6) | (bytes[i + 2]! & 0x3f)
      );
      i += 3;
    } else {
      out += String.fromCodePoint(
        ((b & 0x07) << 18) |
          ((bytes[i + 1]! & 0x3f) << 12) |
          ((bytes[i + 2]! & 0x3f) << 6) |
          (bytes[i + 3]! & 0x3f)
      );
      i += 4;
    }
  }
  return out;
}

/** The charset a page declares (its meta tag wins over the header). */
function detectCharset(bytes: Uint8Array, headerCharset: string | null): string {
  const head = decodeWindows1252(bytes.subarray(0, 2048));
  const meta = head.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1];
  const declared = (meta ?? headerCharset ?? '').toLowerCase();
  if (!declared) return 'utf-8';
  if (declared.includes('1252') || declared.includes('8859-1') || declared === 'latin1') {
    return 'windows-1252';
  }
  return 'utf-8';
}

/**
 * Decodes a page body. `response.text()` assumes UTF-8, but plenty of pages
 * (weather portals, older Indian sites) are windows-1252 — read as UTF-8
 * their "27 °C" arrives as "27 �C", which breaks both the fact extraction
 * and the model's copy of the value.
 */
export function decodePageBytes(bytes: Uint8Array, headerCharset: string | null = null): string {
  const charset = detectCharset(bytes, headerCharset);
  if (charset === 'windows-1252') return decodeWindows1252(bytes);
  const text = decodeUtf8(bytes);
  // A page that lies about its charset: invalid UTF-8 shows up as U+FFFD.
  if (text.includes('�') && bytes.length > 0) return decodeWindows1252(bytes);
  return text;
}

/** Fetches a page directly from the device and extracts readable text from it. */
export async function fetchPageText(
  url: string,
  maxChars = 4000,
  signal?: AbortSignal
): Promise<string> {
  try {
    const text = await fetchPageTextInner(url, maxChars, signal);
    probe('search.page-read', true);
    return text;
  } catch (e) {
    // A user stop already fired chat.stop — don't spam a failure probe per page.
    if (!isAbortError(e)) probeFail('search.page-read', e);
    throw e;
  }
}

async function fetchPageTextInner(
  url: string,
  maxChars: number,
  signal?: AbortSignal
): Promise<string> {
  const response = await fetchWithTimeout(
    url,
    {
      signal,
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
  const html = await readResponseHtml(response);
  return extractReadableText(html, maxChars);
}

/**
 * Reads the body as bytes and decodes it with the page's own charset.
 * Falls back to `text()` when the runtime cannot give bytes.
 */
async function readResponseHtml(response: Response): Promise<string> {
  const headerCharset =
    response.headers?.get?.('content-type')?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? null;
  try {
    const buffer = await response.arrayBuffer();
    return decodePageBytes(new Uint8Array(buffer), headerCharset);
  } catch {
    return await response.text();
  }
}
