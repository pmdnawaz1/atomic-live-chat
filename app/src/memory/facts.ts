/**
 * Durable fact extraction ("Facts" tier): stable key-value items pulled from
 * user turns — "reply language: Hindi" — upserted so facts never pile up.
 * Rules only; anything the patterns miss still lands in semantic chunks,
 * which is the right tier for one-off remarks ("Remember: I like tea").
 */

import { MemoryDb } from './store';

export interface ExtractedFact {
  key: string;
  value: string;
}

const MAX_KEY = 60;
const MAX_VALUE = 200;

const LANGUAGE_RE = /\b(?:reply|respond|answer|speak|talk|write)\s+(?:to\s+me\s+)?in\s+([a-z]+)/i;
const DIET_RE =
  /\bi'?m\s+(?:a\s+)?(vegetarian|vegan|non-?vegetarian|non-?veg|veg|gluten-?free|lactose-?free|jain)\b/i;
/** "my X is [called] Y" — the workhorse: names, places, pets, preferences. */
const MY_X_IS_Y_RE = /\bmy\s+([a-z][a-z' ]{0,40}?)\s+is\s+(?:called\s+)?([^.,;!?]{1,200})/i;

function clean(value: string, max: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Extracts durable facts from one user turn. First match wins per key;
 * questions ("What is my dog's name?") never match — the patterns need a
 * statement shape ("my X is Y").
 */
export function extractFacts(text: string): ExtractedFact[] {
  const facts: ExtractedFact[] = [];
  const seen = new Set<string>();
  const add = (key: string, value: string) => {
    const k = clean(key, MAX_KEY).toLowerCase();
    const v = clean(value, MAX_VALUE);
    if (k && v && !seen.has(k)) {
      seen.add(k);
      facts.push({ key: k, value: v });
    }
  };

  const lang = text.match(LANGUAGE_RE);
  if (lang?.[1]) add('reply language', capitalize(lang[1]));

  const diet = text.match(DIET_RE);
  if (diet?.[1]) add('diet', diet[1].toLowerCase());

  const mine = text.match(MY_X_IS_Y_RE);
  if (mine?.[1] && mine?.[2]) add(mine[1], mine[2]);

  return facts;
}

/** Extracts from a user turn and upserts into the facts table. Returns what was learned. */
export function learnFacts(
  db: MemoryDb,
  text: string,
  sourceMsg: number | null = null,
  now?: number
): ExtractedFact[] {
  const facts = extractFacts(text);
  for (const f of facts) db.upsertFact(f.key, f.value, sourceMsg, now);
  return facts;
}
