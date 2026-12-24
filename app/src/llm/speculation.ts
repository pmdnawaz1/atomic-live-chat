/**
 * Phone-native speculation lite.
 *
 * EAGLE-3 needs a trained draft network and logits from the target model —
 * neither is available through react-native-executorch's runner. This module
 * takes the same idea one step closer to the device: use text the phone
 * already has (earlier assistant turns, retrieved web passages, pinned facts)
 * as the draft, then let `sharedEngine` verify its last token before keeping
 * it. No second model, no server, no new native code.
 */

export interface DraftPrefix {
  text: string;
  source: 'history' | 'web' | 'fact';
  /** How many query words matched; a rough confidence score. */
  matchWords: number;
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'can',
  'do',
  'for',
  'from',
  'how',
  'i',
  'in',
  'is',
  'it',
  'me',
  'my',
  'of',
  'on',
  'or',
  'so',
  'that',
  'the',
  'this',
  'to',
  'was',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
  'you',
  'your',
]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

/** Preserve the original spelling/punctuation of the matched span. */
function originalSpan(source: string, startIdx: number, count: number): string {
  const matches = [...source.matchAll(/\S+/g)];
  return matches
    .slice(Math.max(0, startIdx), Math.max(0, startIdx) + count)
    .map((m) => m[0])
    .join(' ')
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.!?]+$/g, '');
}

interface Candidate {
  source: DraftPrefix['source'];
  text: string;
  matchWords: number;
}

function findInSource(
  queryWords: string[],
  sourceText: string,
  source: DraftPrefix['source'],
  maxDraftWords: number
): Candidate | null {
  const hay = words(sourceText);
  if (hay.length === 0) return null;
  const maxMatch = Math.min(queryWords.length, 6);
  // Longest suffix of the query that appears in this source wins.
  for (let n = maxMatch; n >= 3; n--) {
    const tail = queryWords.slice(-n);
    for (let i = 0; i <= hay.length - n; i++) {
      if (hay.slice(i, i + n).every((w, k) => w === tail[k])) {
        const raw = sourceText.match(/\S+/g) ?? [];
        // `words()` dropped stop words, so map back approximately: take the
        // raw tokens after the n-th surviving word from the start.
        let seen = 0;
        let rawStart = 0;
        for (; rawStart < raw.length; rawStart++) {
          const cleaned = raw[rawStart]!.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
          if (cleaned.length > 1 && !STOP_WORDS.has(cleaned)) {
            seen++;
            if (seen === i + n) {
              rawStart++;
              break;
            }
          }
        }
        const draft = originalSpan(sourceText, rawStart, maxDraftWords);
        if (draft.split(/\s+/).length >= 2) {
          return { source, text: draft, matchWords: n };
        }
      }
    }
  }
  return null;
}

/**
 * Builds a short candidate assistant prefix from text already on the device.
 * Returns null when there is no confident match — speculation must never fire
 * on a guess.
 */
export function buildDraftPrefix(opts: {
  query: string;
  history: readonly { role: string; content: string }[];
  webBlock?: string;
  facts?: readonly string[];
  maxDraftWords?: number;
  minMatchWords?: number;
}): DraftPrefix | null {
  const q = words(opts.query);
  if (q.length < 3) return null;
  const maxDraftWords = opts.maxDraftWords ?? 8;
  const minMatch = opts.minMatchWords ?? 3;

  const sources: [DraftPrefix['source'], string][] = [];
  for (let i = opts.history.length - 1; i >= 0; i--) {
    const m = opts.history[i]!;
    if (m.role === 'assistant' && m.content.trim()) sources.push(['history', m.content]);
  }
  if (opts.webBlock?.trim()) sources.push(['web', opts.webBlock]);
  for (const fact of opts.facts ?? []) {
    if (fact.trim()) sources.push(['fact', fact]);
  }

  let best: Candidate | null = null;
  for (const [source, text] of sources) {
    const candidate = findInSource(q, text, source, maxDraftWords);
    if (
      candidate &&
      candidate.matchWords >= minMatch &&
      (!best || candidate.matchWords > best.matchWords)
    ) {
      best = candidate;
    }
  }
  return best ? { text: best.text, source: best.source, matchWords: best.matchWords } : null;
}

/** Verdict helper shared with the engine; exported for unit tests. */
export function draftTokenAgrees(produced: string, expected: string): boolean {
  const a = produced.trim().toLowerCase();
  const b = expected.trim().toLowerCase();
  return a.length > 0 && (b.startsWith(a) || a.startsWith(b));
}
