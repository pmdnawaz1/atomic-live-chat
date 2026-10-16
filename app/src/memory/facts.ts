/**
 * Durable fact extraction ("Facts" tier): stable key-value items pulled from
 * user turns or autonomous model directives — "reply language: Hindi" —
 * upserted so facts never pile up (MemGPT arXiv:2310.08560).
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
 * Extracts durable facts from text via rules.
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

/**
 * MemGPT-style autonomous memory editing triggers: parses and executes
 * [MEMORY_UPDATE: key = value] and [MEMORY_DELETE: key] or core_memory_* commands.
 */
export function processAutonomousMemoryCommands(
  db: MemoryDb,
  text: string,
  sourceMsg: number | null = null,
  now?: number
): ExtractedFact[] {
  const learned: ExtractedFact[] = [];

  const updateMatches = text.matchAll(
    /\[(?:MEMORY_UPDATE|extract_user_fact):\s*([^=:]+)\s*[:=]\s*([^\]]+)\]/gi
  );
  for (const match of updateMatches) {
    if (match[1] && match[2]) {
      const key = clean(match[1], MAX_KEY).toLowerCase();
      const value = clean(match[2], MAX_VALUE);
      if (key && value) {
        db.upsertFact(key, value, sourceMsg, now);
        learned.push({ key, value });
      }
    }
  }

  const coreAppendMatches = text.matchAll(
    /core_memory_append\s*\(\s*["']?([^,"']+)["']?\s*,\s*["']?([^)"']+)["']?\s*\)/gi
  );
  for (const match of coreAppendMatches) {
    if (match[1] && match[2]) {
      const key = clean(match[1], MAX_KEY).toLowerCase();
      const value = clean(match[2], MAX_VALUE);
      if (key && value) {
        db.upsertFact(key, value, sourceMsg, now);
        learned.push({ key, value });
      }
    }
  }

  const deleteMatches = text.matchAll(
    /\[(?:MEMORY_DELETE|delete_invalid_fact):\s*([^\]]+)\]/gi
  );
  for (const match of deleteMatches) {
    if (match[1]) {
      const key = clean(match[1], MAX_KEY).toLowerCase();
      if (key) db.deleteFact(key);
    }
  }

  const coreDeleteMatches = text.matchAll(
    /core_memory_delete\s*\(\s*["']?([^)"']+)["']?\s*\)/gi
  );
  for (const match of coreDeleteMatches) {
    if (match[1]) {
      const key = clean(match[1], MAX_KEY).toLowerCase();
      if (key) db.deleteFact(key);
    }
  }

  return learned;
}

/** Extracts from turn text and upserts into the facts table. Returns what was learned. */
export function learnFacts(
  db: MemoryDb,
  text: string,
  sourceMsg: number | null = null,
  now?: number
): ExtractedFact[] {
  const ruleFacts = extractFacts(text);
  for (const f of ruleFacts) db.upsertFact(f.key, f.value, sourceMsg, now);
  const autoFacts = processAutonomousMemoryCommands(db, text, sourceMsg, now);
  return [...ruleFacts, ...autoFacts];
}
