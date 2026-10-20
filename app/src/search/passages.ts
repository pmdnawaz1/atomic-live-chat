/**
 * Picks the parts of a scraped page that actually answer the query.
 *
 * Taking the first N chars of a page mostly fed the model navigation menus,
 * cookie banners and headers — so a small model had no facts to work with
 * and fell back to "check these links". Instead: split the page into
 * sentence-sized chunks, score each by how many query terms it mentions, keep
 * the best ones within budget, and return them in their original order so
 * they still read naturally.
 */

const STOPWORDS = new Set(
  (
    'a an the and or but if then than of to in on at by for with from about into over after before ' +
    'is are was were be been being am do does did done have has had having can could will would shall ' +
    'should may might must i me my we our you your he she it its they them their this that these those ' +
    'what which who whom whose when where why how there here not no yes so as just also very too more ' +
    'most some any all each both few many much tell give show explain please know want need like get ' +
    'today now latest current currently whats tell check search web google online internet find look lookup up please show list'
  ).split(' ')
);

/** Folds accents so "Hyderābād" still matches a "Hyderabad" query term. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Lower-cased content words from the query (numbers kept, stopwords dropped). */
export function queryTerms(query: string): string[] {
  const words = fold(query)
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
  return [...new Set(words)];
}

/** Time anchors dropped by `queryTerms` but useful for ranking ("weather today"). */
const TIME_TERMS = ['today', 'tonight', 'tomorrow', 'now', 'current', 'latest'];

/**
 * Ranking vocabulary: content terms plus any time anchor in the query. The
 * stopword list keeps `queryTerms` stable for intent/topic extraction, while
 * passage ranking needs "today" to prefer today's values over evergreen text.
 */
export function rankingTerms(query: string): string[] {
  const lower = fold(query);
  const anchors = TIME_TERMS.filter((t) => new RegExp(`\\b${t}\\b`, 'i').test(lower));
  return [...new Set([...queryTerms(query), ...anchors])];
}

/**
 * Words that recur across several search-result titles. The search engine
 * already corrected typos and understood intent ("fabous movue" → titles all
 * saying "Best Movies of 2026"), so these make a typo'd query still match the
 * right passages.
 */
export function consensusTerms(titles: string[], minCount = 2): string[] {
  const counts = new Map<string, number>();
  for (const title of titles) {
    for (const term of new Set(queryTerms(title))) {
      if (term.length < 3 && !/\d/.test(term)) continue;
      counts.set(term, (counts.get(term) ?? 0) + 1);
    }
  }
  return [...counts].filter(([, n]) => n >= minCount).map(([t]) => t);
}

/** Site chrome that is never an answer: footers, share bars, consent banners. */
const BOILERPLATE =
  /©|all rights reserved|cookie|subscribe|sign (in|up)|newsletter|share (on|this)|copy link|privacy policy|terms of (use|service)|advertis(ement|ing)|^photograph:/i;

/** Units, temperatures, money, counts and scores: the shape of an actual fact. */
const EVIDENCE_RE =
  /[°℃℉]|\b\d+(?:[.,]\d+)?\s*(?:%|mm|cm|km\/h|mph|m\/s|hpa|kpa|hours?|minutes?)\b|\b\d[\d,.]*\s*(?:million|billion|thousand)\b|(?:[$€£₹]\s?\d|\b\d[\d,.]*\s*(?:usd|inr|eur|gbp|rupees?|dollars?)\b)|\b\d{1,3}\s*[-–:]\s*\d{1,3}\b|\b(?:feels like|humidity|wind speed|rain chance|precip\w*)\b/i;

/** A line that is data, not a sentence: keep it even when it is short. */
function isDataLine(line: string): boolean {
  return EVIDENCE_RE.test(line) || (/\|.*\d/.test(line) && line.length < 200);
}

/** True when a text carries any concrete value (used to keep snippets honest). */
export function hasEvidence(text: string): boolean {
  return EVIDENCE_RE.test(text);
}

/**
 * Site navigation: city lists, weekday pickers, breadcrumb strips. They are
 * long enough to pass the length filter but carry no fact, so they must be
 * dropped before they eat the passage budget.
 */
function isNavLine(line: string): boolean {
  const words = line.split(/\s+/);
  const caps = words.filter((w) => /^[\p{Lu}]/u.test(w)).length;
  const lowers = words.filter((w) => /^[\p{Ll}]/u.test(w)).length;
  const months = (
    line.match(
      /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)\b/gi
    ) ?? []
  ).length;
  const separators = (line.match(/[·•]/g) ?? []).length + (line.match(/—/g) ?? []).length;
  if (months >= 3) return true;
  if (/chevron|overflow menu|hamburger/i.test(line)) return true;
  if (separators >= 3 && line.length > 100) return true;
  // City/region lists: mostly capitalized tokens, almost no sentence words.
  if (caps >= 10 && lowers <= caps / 3 && line.length > 80) return true;
  return false;
}

/** Splits sentences without breaking decimals ("21.5 °C" must stay whole). */
function splitSentences(line: string): string[] {
  const dot = '\u0000';
  const safe = line.replace(/(\d)\.(\d)/g, `$1${dot}$2`);
  return (safe.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [safe]).map((s) => s.split(dot).join('.'));
}

/** A short line that introduces the paragraph after it ("3. Kokuho", "Best comedy"). */
function isHeading(line: string): boolean {
  return (
    line.length >= 3 &&
    line.length <= 90 &&
    !/[.!?:]$/.test(line) &&
    (line.match(/\|/g) ?? []).length === 0 &&
    !BOILERPLATE.test(line)
  );
}

/**
 * Splits readable page text into sentence-sized chunks (~40–360 chars).
 *
 * Short lines are mostly menus and buttons and are dropped — except a short
 * line directly followed by a paragraph, which is a heading. List articles put
 * the item's name there ("1. Kokuho" + a paragraph about it), so the heading
 * is kept as a prefix of that paragraph's first chunk; otherwise the names a
 * "top X" answer needs never reach the model.
 */
export function chunkText(text: string): string[] {
  const chunks: string[] = [];
  const lines = text
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const pipeCount = (line.match(/\|/g) ?? []).length;
    // Table rows (stock tables, scoreboards) carry the numbers those queries
    // need: keep each row whole instead of dropping it as a nav menu. Digits
    // distinguish data rows from "Home | News | Sport | …" chrome.
    if (pipeCount >= 2 && /\d/.test(line)) {
      if (BOILERPLATE.test(line) && line.length < 200) continue;
      chunks.push(line);
      continue;
    }
    // "23.6 °C, hazy", "rain chance 5%": short by design, but it is the
    // answer. Keep it before the length filter drops it as a menu item.
    if (isDataLine(line)) {
      if (!BOILERPLATE.test(line)) chunks.push(line);
      continue;
    }
    if (line.length < 40) continue; // menu items, buttons, breadcrumbs
    if (pipeCount >= 3) continue; // "Home | News | Sport | …"
    if (isNavLine(line)) continue;
    if (BOILERPLATE.test(line) && line.length < 200) continue;

    // Look back past an image caption ('Photograph: …') to find the heading.
    let h = i - 1;
    if (h >= 0 && BOILERPLATE.test(lines[h]!) && lines[h]!.length < 120) h -= 1;
    const prev = h >= 0 ? lines[h]! : '';
    // Data lines were already emitted above, so they must not be repeated as
    // the next paragraph's heading.
    const heading = prev.length < 60 && isHeading(prev) && !isDataLine(prev) ? prev : '';

    const sentences = splitSentences(line);
    let current = heading ? `${heading} — ` : '';
    let first = true;
    for (const s of sentences) {
      const sentence = s.trim();
      if (!sentence || BOILERPLATE.test(sentence)) continue;
      if (!first && current.length + sentence.length > 320) {
        chunks.push(current);
        current = sentence;
      } else {
        current =
          current && !current.endsWith('— ') ? `${current} ${sentence}` : `${current}${sentence}`;
      }
      first = false;
    }
    if (current.length >= 40) chunks.push(current);
  }
  return chunks;
}

/**
 * Merges sentence-sized chunks into ~200–300 token passages (~1000 chars)
 * for grounding: one passage carries a whole fact instead of a fragment.
 */
export function chunkTextLong(text: string, targetChars = 1000): string[] {
  const out: string[] = [];
  let current = '';
  for (const c of chunkText(text)) {
    if (current && current.length + c.length + 1 > targetChars) {
      out.push(current);
      current = c;
    } else {
      current = current ? `${current} ${c}` : c;
    }
  }
  if (current) out.push(current);
  return out;
}

/**
 * Conservative plural stem, applied to query terms and passage words alike so
 * both sides always agree. Only a trailing "s" is stripped, and never from
 * words where it is not a plural: ss/us/is endings ("glass", "campus",
 * "tennis") and the known non-plural "news" (which must not become "new").
 */
function stemTerm(word: string): string {
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is|news)$/.test(word)) {
    return word.slice(0, -1);
  }
  return word;
}

/** Lower-cased whole words of a text, stemmed — the matching vocabulary. */
function textWordCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of fold(text).match(/[\p{L}\p{N}]+/gu) ?? []) {
    const stemmed = stemTerm(word);
    counts.set(stemmed, (counts.get(stemmed) ?? 0) + 1);
  }
  return counts;
}

function scoreChunk(chunk: string, terms: string[]): number {
  if (terms.length === 0) return 0;
  // Whole-word matching: a substring indexOf let "stock" match "livestock"
  // and "cats"→"cat" match "certificate", collapsing the ranking.
  const words = textWordCounts(chunk);
  let distinct = 0;
  let total = 0;
  for (const rawTerm of terms) {
    const hits = words.get(stemTerm(rawTerm)) ?? 0;
    if (hits === 0) continue;
    distinct += 1;
    total += hits;
  }
  if (distinct === 0) return 0;
  // Coverage of distinct query terms matters most; repeats and concrete
  // numbers (prices, dates, scores) are tie-breakers.
  const hasNumber = /\d/.test(chunk) ? 0.3 : 0;
  // A value (temperature, price, score) is worth more than another mention,
  // and a nav strip that repeats the query words is worth less.
  const evidence = EVIDENCE_RE.test(chunk) ? 1.5 : 0;
  const nav = isNavLine(chunk) ? 1.5 : 0;
  return Math.max(0, distinct * 2 + Math.min(total, 6) * 0.25 + hasNumber + evidence - nav);
}

/**
 * Sentences that state a concrete value and stay on topic ("today is 32 °C
 * with 5% rain", "the 256GB model costs Rs 82,900"). These are collected
 * before prose passages so a small model sees the answer values first
 * instead of a paragraph of site chrome.
 *
 * `requiredTerms` guards against off-topic numbers (a weather page's
 * "Weather News — dog rescued after 50 hours"): when the result titles agree
 * on an entity (city, product, person), a sentence must mention it.
 */
export function extractEvidenceLines(
  text: string,
  query: string,
  extraTerms: string[] = [],
  requiredTerms: string[] = []
): { text: string; index: number; score: number }[] {
  const terms = [...new Set([...rankingTerms(query), ...extraTerms])];
  const required = [...new Set(requiredTerms)];
  const out: { text: string; index: number; score: number }[] = [];

  text.split(/\n+/).forEach((line, index) => {
    if (line.length < 12) return;
    for (const raw of splitSentences(line)) {
      const sentence = raw.replace(/\s+/g, ' ').trim();
      if (sentence.length < 12 || sentence.length > 260) continue;
      if (BOILERPLATE.test(sentence) && !isDataLine(sentence)) continue;
      const words = textWordCounts(sentence);
      if (required.length > 0 && !required.some((t) => words.get(stemTerm(t)))) continue;
      let hits = 0;
      let total = 0;
      for (const t of terms) {
        const n = words.get(stemTerm(t)) ?? 0;
        if (n > 0) {
          hits += 1;
          total += n;
        }
      }
      const concrete = isDataLine(sentence);
      // A value alone is enough, or two query terms without one.
      if (!concrete && hits < 2) continue;
      out.push({
        text: sentence,
        index,
        score: hits * 1.5 + Math.min(total, 4) * 0.25 + (concrete ? 4 : 0),
      });
    }
  });

  return out.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 6);
}

/** Every chunk of `text` that mentions at least one query term, with its score. */
export function rankChunks(
  text: string,
  query: string,
  extraTerms: string[] = []
): { chunk: string; index: number; score: number }[] {
  const terms = [...new Set([...rankingTerms(query), ...extraTerms])];
  return chunkText(text)
    .map((chunk, index) => ({ chunk, index, score: scoreChunk(chunk, terms) }))
    .filter((c) => c.score > 0);
}

/** `rankChunks` over long passages — the grounding ranker. */
export function rankChunksLong(
  text: string,
  query: string,
  extraTerms: string[] = []
): { chunk: string; index: number; score: number }[] {
  const terms = [...new Set([...rankingTerms(query), ...extraTerms])];
  return chunkTextLong(text)
    .map((chunk, index) => ({ chunk, index, score: scoreChunk(chunk, terms) }))
    .filter((c) => c.score > 0);
}

/**
 * Returns the most query-relevant passages of `text`, joined, within
 * `budgetChars`. Falls back to the first meaningful chunks when nothing
 * matches (e.g. a query in another language).
 */
export function selectRelevantPassages(text: string, query: string, budgetChars: number): string {
  const chunks = chunkText(text);
  if (chunks.length === 0) return '';
  const terms = rankingTerms(query);

  const ranked = chunks
    .map((chunk, index) => ({ chunk, index, score: scoreChunk(chunk, terms) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const pool =
    ranked.length > 0 ? ranked : chunks.map((chunk, index) => ({ chunk, index, score: 0 }));

  const picked: { chunk: string; index: number }[] = [];
  let used = 0;
  for (const c of pool) {
    if (used + c.chunk.length > budgetChars) {
      if (picked.length === 0) {
        picked.push({ chunk: `${c.chunk.slice(0, budgetChars - 1)}…`, index: c.index });
      }
      continue;
    }
    picked.push(c);
    used += c.chunk.length + 1;
  }
  return picked
    .sort((a, b) => a.index - b.index)
    .map((c) => c.chunk)
    .join(' ');
}

/**
 * Share of the query's content words that show up in the results' titles and
 * snippets (0–1). Catches result sets for the wrong query — DuckDuckGo, when
 * half rate-limited, answers 200 with results for a fragment of the query.
 */
export function resultRelevance(
  query: string,
  results: { title: string; snippet: string }[]
): number {
  const terms = queryTerms(query);
  if (terms.length === 0) return 1;
  const text = results
    .slice(0, 5)
    .map((r) => `${r.title} ${r.snippet}`)
    .join(' ');
  const words = textWordCounts(text);
  const hits = terms.filter((t) => (words.get(stemTerm(t)) ?? 0) > 0);
  return hits.length / terms.length;
}
