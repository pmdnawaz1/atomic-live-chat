import { SearchResult, SearchProviderId } from '../types';
import { SEARCH_PROVIDERS } from './index';
import { fetchPageText } from './readability';
import { consensusTerms, rankChunks } from './passages';

/**
 * Strips chat filler that hurts a search query ("… check web", "google it",
 * "search the internet for …"). The search engine copes with typos itself.
 */
export function cleanSearchQuery(text: string): string {
  const cleaned = text
    .replace(
      /\b(please\s+)?(check|search|look\s+(it\s+)?up|google|browse)(\s+(it|this|that))?(\s+(on\s+)?(the\s+)?(web|internet|online|google))?\b/gi,
      ' '
    )
    .replace(/\b(on|from)\s+(the\s+)?(web|internet)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length >= 3 ? cleaned : text.trim();
}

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

/** DuckDuckGo's HTML page mixes in sponsored results behind a y.js redirect. */
function isAd(r: SearchResult): boolean {
  return /duckduckgo\.com\/y\.js|[?&]ad_provider=|bing\.com\/aclick/i.test(r.url);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Sources fed to the model (and shown as citations). */
const MAX_SOURCES = 5;
/** Per-source cap on the search engine's own snippet. */
const SNIPPET_CHARS = 240;

/**
 * Runs a live web search, scrapes the top pages straight from the device, and
 * assembles a compact fact sheet for the local LLM:
 *
 * - every top result contributes its search snippet (dense, on-topic);
 * - the first `pagesToFetch` results also contribute the passages of their page
 *   that best match the query (see passages.ts) — not the page's first N
 *   chars, which were mostly navigation and cookie banners.
 *
 * `totalChars` is the whole block's budget, sized by the caller to the active
 * model's remaining context. Returned `results` are exactly the numbered
 * sources in the block, so [n] citations line up.
 */
export async function buildGroundingContext(
  query: string,
  providerId: SearchProviderId,
  apiKey?: string,
  pagesToFetch = 3,
  totalChars = 4500
): Promise<GroundingContext> {
  const provider = SEARCH_PROVIDERS[providerId];
  const searchQuery = cleanSearchQuery(query);
  const all = await provider.search(searchQuery, apiKey);
  const sources = all.filter((r) => !isAd(r)).slice(0, MAX_SOURCES);
  if (sources.length === 0) return { results: [], contextBlock: '' };

  const snippets = sources.map((r) => r.snippet.slice(0, SNIPPET_CHARS));
  const snippetChars = snippets.reduce((n, sn) => n + sn.length, 0);
  const headerChars = sources.reduce((n, r) => n + r.title.length + 30, 0);
  let budget = Math.max(300, totalChars - snippetChars - headerChars);

  const titleTerms = consensusTerms(sources.map((r) => r.title));

  // Scrape several pages in parallel (each capped by fetchWithTimeout), then
  // rank passages across *all* of them: JS-rendered pages (live price
  // tickers, SPAs) yield nothing, and their share of the budget goes to the
  // pages that do have the facts instead of being wasted.
  const fetchCount = Math.min(pagesToFetch, sources.length);
  const pages = await Promise.all(
    sources.slice(0, fetchCount).map(async (r) => {
      try {
        return await fetchPageText(r.url, 60000);
      } catch {
        return '';
      }
    })
  );

  const candidates = pages
    .flatMap((text, source) =>
      rankChunks(text, searchQuery, titleTerms).map((c) => ({ ...c, source }))
    )
    // Drop passages that just repeat the search snippet.
    .filter((c) => !snippets[c.source]?.includes(c.chunk.slice(0, 60)))
    .sort((x, y) => y.score - x.score || x.index - y.index);

  const picked: Record<number, { chunk: string; index: number }[]> = {};
  for (const c of candidates) {
    if (c.chunk.length + 1 > budget) continue;
    (picked[c.source] ??= []).push(c);
    budget -= c.chunk.length + 1;
  }

  const contextBlock = sources
    .map((r, i) => {
      const passages = (picked[i] ?? [])
        .sort((x, y) => x.index - y.index)
        .map((c) => c.chunk)
        .join(' ');
      const facts = [snippets[i], passages].filter((x) => x && x.trim()).join('\n');
      return `[${i + 1}] ${r.title} — ${hostOf(r.url)}\n${facts || '(no text available)'}`;
    })
    .join('\n\n');

  return { results: sources, contextBlock };
}

/**
 * Builds the user turn sent to the model. Order matters for small models:
 * reference material first, then the question, then the rules — instructions
 * placed last are the ones a 1–4B model actually follows.
 */
export function composePrompt({
  question,
  contextBlock,
  pinnedNotes = [],
  attachment,
  searchFailed,
}: {
  question: string;
  contextBlock?: string;
  pinnedNotes?: string[];
  attachment?: string;
  searchFailed?: string;
}): string {
  const parts: string[] = [];
  if (attachment) parts.push(attachment);
  if (pinnedNotes.length > 0) {
    parts.push(`Things to remember about me:\n${pinnedNotes.map((n) => `- ${n}`).join('\n')}`);
  }

  if (contextBlock) {
    parts.push(`Web search results, fetched just now:\n\n${contextBlock}`);
    parts.push(
      `My question: ${question}\n\n` +
        `Answer using only the facts in the search results above.\n` +
        `Start with one or two sentences that directly answer, with the key fact in bold and its source number. ` +
        `If the answer is several things (movies, products, places, news items), follow with a bullet list, one item per line: bold name, a dash, one short detail, source number. ` +
        `For a single fact, skip the list.\n\n` +
        `Format example only, on a different topic:\n` +
        `The tallest mountains are in the Himalayas, led by **Mount Everest** at 8,849 m [1].\n` +
        `- **K2** — 8,611 m, on the Pakistan–China border [2]\n` +
        `- **Kangchenjunga** — 8,586 m, between Nepal and India [3]\n\n` +
        `Copy names and figures exactly as the results give them; never invent one. ` +
        `Write about the topic, not the results: no "[3] mentions", no "the sources say", no "check the links". ` +
        `If the results don't contain the answer, say so in one sentence and give what they do say.`
    );
  } else if (searchFailed) {
    parts.push(
      `${question}\n\n(A live web search failed: ${searchFailed}. Answer from your own knowledge and mention briefly that live results were unavailable.)`
    );
  } else if (parts.length === 0 && isSmallTalk(question)) {
    // A bare "hi" made the 1.2B model recite its style rules back as a list.
    parts.push(`${question}\n\n(Reply with one short, friendly sentence and ask what I need help with.)`);
  } else {
    parts.push(parts.length > 0 ? `My question: ${question}` : question);
  }
  return parts.join('\n\n---\n\n');
}

/** Greetings, thanks and acknowledgements — no question to answer. */
export function isSmallTalk(text: string): boolean {
  return /^\s*(hi+|hey+|hello+|yo|hola|namaste|good (morning|afternoon|evening|night)|thanks?( you)?|thank u|thx|ok(ay)?|cool|nice|great|bye|see you|how are you( doing)?|what'?s up|sup)\s*[!.?]*\s*(there|buddy|bro|man)?\s*[!.?]*\s*$/i.test(
    text
  );
}
