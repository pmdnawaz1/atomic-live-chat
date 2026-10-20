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

/** Lower-cased content words from the query (numbers kept, stopwords dropped). */
export function queryTerms(query: string): string[] {
  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
  return [...new Set(words)];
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
    if (line.length < 40) continue; // menu items, buttons, breadcrumbs
    if (pipeCount >= 3) continue; // "Home | News | Sport | …"
    if (BOILERPLATE.test(line) && line.length < 200) continue;

    // Look back past an image caption ('Photograph: …') to find the heading.
    let h = i - 1;
    if (h >= 0 && BOILERPLATE.test(lines[h]!) && lines[h]!.length < 120) h -= 1;
    const prev = h >= 0 ? lines[h]! : '';
    const heading = prev.length < 60 && isHeading(prev) ? prev : '';

    const sentences = line.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [line];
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
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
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
  return distinct * 2 + Math.min(total, 6) * 0.25 + hasNumber;
}

/** Every chunk of `text` that mentions at least one query term, with its score. */
export function rankChunks(
  text: string,
  query: string,
  extraTerms: string[] = []
): { chunk: string; index: number; score: number }[] {
  const terms = [...new Set([...queryTerms(query), ...extraTerms])];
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
  const terms = [...new Set([...queryTerms(query), ...extraTerms])];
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
  const terms = queryTerms(query);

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
