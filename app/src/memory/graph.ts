/**
 * SmartRAG Native Graph Memory & Multi-Hop Retrieval (arXiv:2607.14661v1).
 *
 * Implements:
 * 1. Perception: On-device entity discovery & subject-predicate-object triplet extraction.
 * 2. Memory: MRGraph 3-layer graph table updates (Entities, Triplets, Entity-Paragraph links with provenance).
 * 3. Focus / Thinking: Plan-guided multi-hop query decomposition & neighborhood expansion.
 */

import { MemoryDb, RecalledChunk, TripletDetail } from './store';
import { normalizeQuery } from './hash';

export interface ExtractedEntity {
  name: string;
  type: string;
}

export interface ExtractedTriplet {
  subject: string;
  predicate: string;
  object: string;
}

export interface HopQuery {
  seedEntity: string;
  relationPhrase?: string;
  hopNumber: number;
}

export interface MultiHopPlan {
  originalQuery: string;
  seedEntities: string[];
  hops: HopQuery[];
}

export interface GraphEvidence {
  seedEntities: string[];
  triplets: TripletDetail[];
  chunks: RecalledChunk[];
}

// Verb relation extraction patterns
const VERB_RELATION_RE =
  /\b([A-Za-z0-9'\s]{1,30}?)\s+(is|was|are|were|has|have|works at|lives in|likes|loves|prefers|uses|built|created|wrote|discovered|invented|found|located in|born in)\s+([A-Za-z0-9'\s]{1,30}?)(?=[.,;!?]|$)/gi;

const MY_RELATION_RE =
  /\bmy\s+([a-zA-Z][a-zA-Z'\s]{0,25}?)\s+is\s+(?:called\s+)?([^.,;!?]{1,50})/gi;

const TRIPLET_TAG_RE =
  /\[(?:TRIPLET|GRAPH_UPDATE):\s*([^|-]+)\s*(?:\||-)\s*([^|-]+)\s*(?:\||-|>)\s*([^\]]+)\]/gi;

const PROPER_NOUN_SPAN_RE = /\b([A-Z][a-z0-9]+(?:\s+[A-Z][a-z0-9]+)*)\b/g;

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'this',
  'that',
  'these',
  'those',
  'what',
  'where',
  'when',
  'who',
  'how',
  'why',
  'is',
  'are',
  'was',
  'were',
]);

/** Clean and sanitize text string */
function cleanSpan(str: string, maxLen = 50): string {
  return str.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Perception Module: Extracts entity spans and types from text.
 */
export function extractEntities(text: string): ExtractedEntity[] {
  const entities: ExtractedEntity[] = [];
  const seen = new Set<string>();

  const add = (name: string, type = 'entity') => {
    const cleaned = cleanSpan(name);
    const norm = normalizeQuery(cleaned);
    if (cleaned && norm.length >= 2 && !STOP_WORDS.has(norm) && !seen.has(norm)) {
      seen.add(norm);
      entities.push({ name: cleaned, type });
    }
  };

  // Match proper noun phrases
  const matches = text.matchAll(PROPER_NOUN_SPAN_RE);
  for (const match of matches) {
    if (match[1]) add(match[1], 'proper_noun');
  }

  // Match explicitly tagged entities & triplets
  const triplets = extractTriplets(text);
  for (const t of triplets) {
    add(t.subject, 'entity');
    add(t.object, 'entity');
  }

  return entities;
}

/**
 * Perception Module: On-device triplet extraction (subject, predicate, object).
 */
export function extractTriplets(text: string): ExtractedTriplet[] {
  const triplets: ExtractedTriplet[] = [];
  const seen = new Set<string>();

  const add = (sub: string, pred: string, obj: string) => {
    const s = cleanSpan(sub);
    const p = cleanSpan(pred).toLowerCase();
    const o = cleanSpan(obj);
    if (
      s &&
      p &&
      o &&
      normalizeQuery(s) !== normalizeQuery(o) &&
      s.length <= 35 &&
      o.length <= 35
    ) {
      const key = `${normalizeQuery(s)}|${p}|${normalizeQuery(o)}`;
      if (!seen.has(key)) {
        seen.add(key);
        triplets.push({ subject: s, predicate: p, object: o });
      }
    }
  };

  // 1. Explicit tags [TRIPLET: Alice | works at | Acme Corp]
  const tagMatches = text.matchAll(TRIPLET_TAG_RE);
  for (const match of tagMatches) {
    if (match[1] && match[2] && match[3]) {
      add(match[1], match[2], match[3]);
    }
  }

  // Split clauses on sentence delimiters or conjunctions
  const clauses = text.split(/(?:[.,;!?]|\band\b|\bbut\b)/i);
  for (const clause of clauses) {
    const verbMatches = clause.matchAll(VERB_RELATION_RE);
    for (const match of verbMatches) {
      if (match[1] && match[2] && match[3]) {
        add(match[1], match[2], match[3]);
      }
    }

    const myMatches = clause.matchAll(MY_RELATION_RE);
    for (const match of myMatches) {
      if (match[1] && match[2]) {
        add('User', `has ${match[1].trim()}`, match[2].trim());
      }
    }
  }

  return triplets;
}

/**
 * Memory Module: Extract and store graph entities, triplets, and entity-paragraph links in SQLite.
 */
export function extractAndStoreGraph(
  db: MemoryDb,
  text: string,
  sourceMsgId: number | null = null,
  chunkId?: number,
  now?: number
): { entities: ExtractedEntity[]; triplets: ExtractedTriplet[] } {
  const ts = now ?? Date.now();
  const entities = extractEntities(text);
  const triplets = extractTriplets(text);

  // Store entities and link to chunk
  for (const ent of entities) {
    const entityId = db.upsertEntity(ent.name, ent.type, undefined, ts);
    if (chunkId !== undefined) {
      db.linkEntityToChunk(entityId, chunkId, 1.0);
    }
  }

  // Store triplets and link subject/object to chunk
  for (const trip of triplets) {
    const tripId = db.insertTriplet(trip.subject, trip.predicate, trip.object, sourceMsgId, ts);
    if (chunkId !== undefined && tripId) {
      const sub = db.getEntity(trip.subject);
      const obj = db.getEntity(trip.object);
      if (sub) db.linkEntityToChunk(sub.id, chunkId, 1.0);
      if (obj) db.linkEntityToChunk(obj.id, chunkId, 1.0);
    }
  }

  return { entities, triplets };
}

/**
 * Thinking Module: Question Decomposition into a Multi-Hop Retrieval Plan.
 */
export function planMultiHopQuery(query: string): MultiHopPlan {
  const candidates = extractEntities(query);
  const seedEntities = candidates.map((c) => c.name);

  const hops: HopQuery[] = [];
  const relMatches = query.match(
    /\b(author of|born in|located in|price of|creator of|capital of|founder of|works at|wife of|husband of|child of)\b/gi
  );

  if (seedEntities.length > 0) {
    seedEntities.forEach((seed, idx) => {
      hops.push({
        seedEntity: seed,
        relationPhrase: relMatches?.[idx] ? relMatches[idx].toLowerCase() : undefined,
        hopNumber: idx + 1,
      });
    });
  } else {
    // If no proper noun extracted, use normalized query terms as candidate seed
    const norm = normalizeQuery(query);
    if (norm) {
      hops.push({ seedEntity: norm, hopNumber: 1 });
    }
  }

  return {
    originalQuery: query,
    seedEntities: seedEntities.length > 0 ? seedEntities : [query],
    hops,
  };
}

/**
 * True when a stored predicate matches a planned relation phrase (either
 * direction: "author of" matches "author", "born in" matches "born in").
 */
function matchesRelationPhrase(predicate: string, phrase: string): boolean {
  const p = predicate.toLowerCase();
  const q = phrase.toLowerCase();
  return p.includes(q) || q.includes(p);
}

/**
 * Breadth-first expansion over the planned hops: round one queries the seed
 * set, each further round expands the entities discovered by the previous
 * one, up to the number of planned hops (capped: dense graphs fan out fast).
 * Triplets matching a hop's relation phrase rank first; the rest still ride
 * along, since phrasing ("author of") rarely equals the stored verb ("wrote").
 */
function expandMultiHop(
  db: MemoryDb,
  plan: MultiHopPlan,
  limitChunks: number
): { triplets: TripletDetail[]; chunks: RecalledChunk[] } {
  const seeds = plan.seedEntities.length > 0 ? plan.seedEntities : [plan.originalQuery];
  const depth = Math.min(Math.max(plan.hops.length, 1), 3);
  const phrases = plan.hops.map((h) => h.relationPhrase).filter((p): p is string => !!p);
  const tripletById = new Map<number, TripletDetail>();
  const chunkById = new Map<number, RecalledChunk>();
  const queried = new Set<string>();
  let frontier = [...seeds];
  for (let d = 0; d < depth && frontier.length > 0; d++) {
    const fresh = frontier.filter((n) => {
      const key = normalizeQuery(n);
      if (!key || queried.has(key)) return false;
      queried.add(key);
      return true;
    });
    if (fresh.length === 0) break;
    const nb = db.getGraphNeighborhood(fresh, limitChunks);
    const next: string[] = [];
    for (const t of nb.triplets) {
      if (!tripletById.has(t.id)) {
        tripletById.set(t.id, t);
        next.push(t.subject, t.object);
      }
    }
    for (const c of nb.chunks) {
      if (!chunkById.has(c.id)) chunkById.set(c.id, c);
    }
    frontier = next.slice(0, 20);
  }
  const triplets = [...tripletById.values()];
  if (phrases.length > 0) {
    triplets.sort(
      (a, b) =>
        Number(phrases.some((q) => matchesRelationPhrase(b.predicate, q))) -
        Number(phrases.some((q) => matchesRelationPhrase(a.predicate, q)))
    );
  }
  return { triplets, chunks: [...chunkById.values()].slice(0, limitChunks) };
}

/**
 * Focus Module: Retrieve MRGraph evidence (neighborhood expansion) using multi-hop plan.
 */
export function retrieveGraphEvidence(
  db: MemoryDb,
  plan: MultiHopPlan,
  limitChunks = 10
): GraphEvidence {
  const seeds = plan.seedEntities;
  const neighborhood = expandMultiHop(db, plan, limitChunks);

  return {
    seedEntities: seeds,
    triplets: neighborhood.triplets,
    chunks: neighborhood.chunks,
  };
}
