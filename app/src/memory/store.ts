/**
 * Typed repository over the memory SQLite schema (`sql.ts`). One class, one
 * SQL dialect, two drivers (op-sqlite on device, better-sqlite3 in jest) —
 * so the shipped queries are the tested queries.
 *
 * Vector search has two paths:
 * - `vec0` (sqlite-vec) when the module is present — fast KNN in SQL;
 * - a BLOB fallback table scanned with cosine similarity in JS otherwise.
 * Embeddings are always written to the fallback table too, so a build that
 * gains (or loses) the vec extension keeps working with no migration.
 */

import {
  DEFAULT_VECTOR_DIM,
  MAX_CHUNKS,
  MAX_EMBED_CACHE_ROWS,
  MAX_ENTITIES,
  MAX_ENTITY_LINKS,
  MAX_MESSAGES_PER_SESSION,
  MAX_SEMANTIC_CACHE_ROWS,
  MAX_TRIPLETS,
  SCHEMA_STATEMENTS,
  SCHEMA_VERSION,
  vecTableStatement,
} from './sql';
import { SqlDriver, firstRow, toBytes } from './driver';
import { bytesToFloats, cosineSim, floatsToBytes, rrfFuse } from './vectors';
import { queryTerms } from '../search/passages';
import { hashText, normalizeQuery } from './hash';

export interface MsgRow {
  id: number;
  session_id: string;
  role: string;
  content: string;
  ts: number;
  tokens: number;
}

export interface SummaryRow {
  session_id: string;
  text: string;
  covers_upto_msg: number;
}

export interface FactRow {
  id: number;
  key: string;
  value: string;
  source_msg: number | null;
  updated: number;
}

export interface ChunkRow {
  id: number;
  kind: string;
  ref_id: number | null;
  text: string;
  ts: number;
}

export interface RecalledChunk extends ChunkRow {
  score: number;
}

export interface SearchCacheRow {
  qhash: string;
  query: string;
  results_json: string;
  fetched: number;
  ttl_s: number;
}

export interface SemanticHit {
  reply: string;
  query: string;
  similarity: number;
}

export interface EntityRow {
  id: number;
  name: string;
  name_hash: string;
  entity_type: string;
  embedding: Uint8Array | null;
  ts: number;
}

export interface TripletRow {
  id: number;
  subject_id: number;
  predicate: string;
  object_id: number;
  source_msg_id: number | null;
  ts: number;
}

export interface TripletDetail {
  id: number;
  subject: string;
  predicate: string;
  object: string;
  sourceMsgId: number | null;
}

export interface EntityParagraphRow {
  entity_id: number;
  chunk_id: number;
  provenance_score: number;
}

export interface EntityClusterRow {
  id: number;
  name: string;
  centroid_vec: Uint8Array | null;
  summary_text: string | null;
  ts: number;
}

export interface GraphNeighborhood {
  entities: EntityRow[];
  triplets: TripletDetail[];
  chunks: RecalledChunk[];
}

export interface GraphStats {
  entities: number;
  triplets: number;
  entityParagraphs: number;
  entityClusters: number;
}

export interface MemoryStats {
  messages: number;
  chunks: number;
  facts: number;
  searchCache: number;
  embedCache: number;
  semanticCache: number;
  graphStats?: GraphStats;
}

// Named single-identifier row types: babel-preset-expo misparses inline
// object-literal type arguments at call sites (all<{...}>), so every
// driver call uses one of these.
interface NameRow {
  name: string;
}
interface ValueRow {
  value: string;
}
interface CountRow {
  n: number;
}
interface IdRow {
  id: number;
}
interface ChunkVecRow {
  chunk_id: number;
  vec: unknown;
}
interface BlobRow {
  vec: unknown;
}
interface SemanticRow {
  query: string;
  embedding: unknown;
  reply: string;
}

export interface MemoryDbOptions {
  /** Embedding width for the vec table. Default 256 (see `sql.ts`). */
  vectorDim?: number;
  /** Max rows in `chunks` before oldest-first pruning. Default MAX_CHUNKS. */
  maxChunks?: number;
}

/** Builds a safe FTS5 MATCH expression (OR of quoted terms) or null when there are no terms. */
export function buildFtsMatch(query: string): string | null {
  const terms = queryTerms(query)
    .map((t) => t.replace(/"/g, ''))
    .filter((t) => t.length > 0);
  if (terms.length === 0) return null;
  return terms.map((t) => `"${t}"`).join(' OR ');
}

export class MemoryDb {
  private driver: SqlDriver;
  private dim: number;
  private maxChunks: number;
  private vec = false;
  private inited = false;

  constructor(driver: SqlDriver, opts: MemoryDbOptions = {}) {
    this.driver = driver;
    this.dim = opts.vectorDim ?? DEFAULT_VECTOR_DIM;
    this.maxChunks = opts.maxChunks ?? MAX_CHUNKS;
  }

  get vectorDim(): number {
    return this.dim;
  }

  /** True when the `vec0` module answered. False → BLOB fallback path. */
  get vecAvailable(): boolean {
    return this.vec;
  }

  /** Creates the schema if needed. Idempotent; safe to call on every launch. */
  init(): void {
    if (this.inited) return;
    for (const stmt of SCHEMA_STATEMENTS) this.driver.run(stmt);
    this.setMeta('schema_version', String(SCHEMA_VERSION));
    this.initVecTable();
    this.inited = true;
  }

  private initVecTable(): void {
    const existing = this.driver.all<NameRow>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'chunks_vec'`
    );
    if (existing.length > 0) {
      // Table survived from an earlier run: keep it unless the configured
      // width changed, in which case every stored vector is stale.
      if (this.getMeta('vec_dim') !== String(this.dim)) {
        this.driver.run(`DROP TABLE chunks_vec`);
        try {
          this.driver.run(vecTableStatement(this.dim));
        } catch {
          // No vec0 module on this build: clear the stale fallback rows and
          // use the BLOB path instead of throwing out of init().
          this.driver.run(`DELETE FROM chunk_embeddings`);
          this.setMeta('vec_dim', String(this.dim));
          this.vec = false;
          return;
        }
        this.driver.run(`DELETE FROM chunk_embeddings`);
        this.setMeta('vec_dim', String(this.dim));
      }
      this.vec = true;
      return;
    }
    try {
      this.driver.run(vecTableStatement(this.dim));
      this.setMeta('vec_dim', String(this.dim));
      this.vec = true;
    } catch {
      // No vec0 module (stock op-sqlite / better-sqlite3): fallback path.
      this.vec = false;
    }
  }

  getMeta(key: string): string | undefined {
    const row = firstRow<ValueRow>(
      this.driver.all<ValueRow>(`SELECT value FROM meta WHERE key = ?`, [key])
    );
    return row?.value;
  }

  setMeta(key: string, value: string): void {
    this.driver.run(
      `INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = ?`,
      [key, value, value]
    );
  }

  // ---- Message log (short-term tier) ----

  logMessage(
    sessionId: string,
    role: string,
    content: string,
    tokens: number,
    ts?: number
  ): number {
    const res = this.driver.run(
      `INSERT INTO messages(session_id, role, content, ts, tokens) VALUES (?, ?, ?, ?, ?)`,
      [sessionId, role, content, ts ?? Date.now(), tokens]
    );
    return res.lastInsertRowid;
  }

  /** Whole session, oldest first — what the 30-chat replay test reads back. */
  replay(sessionId: string): MsgRow[] {
    return this.driver.all<MsgRow>(`SELECT * FROM messages WHERE session_id = ? ORDER BY id ASC`, [
      sessionId,
    ]);
  }

  /** Last `limit` turns, oldest first (prompt order, not result order). */
  recentTurns(sessionId: string, limit: number): MsgRow[] {
    const rows = this.driver.all<MsgRow>(
      `SELECT * FROM messages WHERE session_id = ? ORDER BY id DESC LIMIT ?`,
      [sessionId, Math.max(0, Math.floor(limit))]
    );
    return rows.reverse();
  }

  messageCount(sessionId: string): number {
    const row = firstRow<CountRow>(
      this.driver.all<CountRow>(`SELECT COUNT(*) AS n FROM messages WHERE session_id = ?`, [
        sessionId,
      ])
    );
    return row?.n ?? 0;
  }

  /**
   * Keeps the newest `keepLast` messages of a session, dropping older ones.
   * The rolling summary holds aging turns, so the log stays bounded.
   * Returns rows removed.
   */
  pruneMessages(sessionId: string, keepLast = MAX_MESSAGES_PER_SESSION): number {
    const keep = Math.max(0, Math.floor(keepLast));
    return this.driver.run(
      `DELETE FROM messages WHERE session_id = ? AND id NOT IN (
         SELECT id FROM messages WHERE session_id = ? ORDER BY id DESC LIMIT ?
       )`,
      [sessionId, sessionId, keep]
    ).changes;
  }

  deleteSession(sessionId: string): void {
    // Chunks, facts and triplets point at message rows: remove the session's
    // linked rows too (chunks go through deleteChunk so embeddings and graph
    // links are cleared), otherwise they stay recallable after deletion.
    const chunkIds = this.driver.all<IdRow>(
      `SELECT id FROM chunks WHERE ref_id IN (SELECT id FROM messages WHERE session_id = ?)`,
      [sessionId]
    );
    for (const c of chunkIds) this.deleteChunk(c.id);
    this.driver.run(
      `DELETE FROM facts WHERE source_msg IN (SELECT id FROM messages WHERE session_id = ?)`,
      [sessionId]
    );
    this.driver.run(
      `DELETE FROM triplets WHERE source_msg_id IN (SELECT id FROM messages WHERE session_id = ?)`,
      [sessionId]
    );
    this.deleteOrphanEntities();
    this.driver.run(`DELETE FROM messages WHERE session_id = ?`, [sessionId]);
    this.driver.run(`DELETE FROM summaries WHERE session_id = ?`, [sessionId]);
  }

  /** Drops entities no triplet or chunk link references anymore. Returns rows removed. */
  deleteOrphanEntities(): number {
    return this.driver.run(
      `DELETE FROM entities WHERE id NOT IN (SELECT subject_id FROM triplets)
       AND id NOT IN (SELECT object_id FROM triplets)
       AND id NOT IN (SELECT entity_id FROM entity_paragraphs)`
    ).changes;
  }

  // ---- Rolling summaries ----

  getSummary(sessionId: string): SummaryRow | undefined {
    return firstRow<SummaryRow>(
      this.driver.all(`SELECT * FROM summaries WHERE session_id = ?`, [sessionId])
    );
  }

  saveSummary(sessionId: string, text: string, coversUpToMsg: number): void {
    this.driver.run(
      `INSERT INTO summaries(session_id, text, covers_upto_msg) VALUES (?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET text = ?, covers_upto_msg = ?`,
      [sessionId, text, coversUpToMsg, text, coversUpToMsg]
    );
  }

  // ---- Facts (durable tier) ----

  upsertFact(key: string, value: string, sourceMsg: number | null = null, now?: number): void {
    this.driver.run(
      `INSERT INTO facts(key, value, source_msg, updated) VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = ?, source_msg = ?, updated = ?`,
      [key, value, sourceMsg, now ?? Date.now(), value, sourceMsg, now ?? Date.now()]
    );
  }

  getFact(key: string): FactRow | undefined {
    return firstRow<FactRow>(this.driver.all(`SELECT * FROM facts WHERE key = ?`, [key]));
  }

  listFacts(): FactRow[] {
    return this.driver.all<FactRow>(`SELECT * FROM facts ORDER BY key ASC`);
  }

  searchFacts(query: string, limit = 50): FactRow[] {
    const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    return this.driver.all<FactRow>(
      `SELECT * FROM facts WHERE key LIKE ? ESCAPE '\\' OR value LIKE ? ESCAPE '\\' ORDER BY updated DESC LIMIT ?`,
      [like, like, limit]
    );
  }

  deleteFact(key: string): boolean {
    return this.driver.run(`DELETE FROM facts WHERE key = ?`, [key]).changes > 0;
  }

  factCount(): number {
    return firstRow<CountRow>(this.driver.all<CountRow>(`SELECT COUNT(*) AS n FROM facts`))?.n ?? 0;
  }

  // ---- Semantic chunks ----

  addChunk(kind: string, text: string, refId: number | null = null, ts?: number): number {
    const res = this.driver.run(`INSERT INTO chunks(kind, ref_id, text, ts) VALUES (?, ?, ?, ?)`, [
      kind,
      refId,
      text,
      ts ?? Date.now(),
    ]);
    return res.lastInsertRowid;
  }

  getChunk(id: number): ChunkRow | undefined {
    return firstRow<ChunkRow>(this.driver.all(`SELECT * FROM chunks WHERE id = ?`, [id]));
  }

  chunkCount(): number {
    return (
      firstRow<CountRow>(this.driver.all<CountRow>(`SELECT COUNT(*) AS n FROM chunks`))?.n ?? 0
    );
  }

  deleteChunk(id: number): void {
    this.driver.run(`DELETE FROM chunks WHERE id = ?`, [id]); // FTS rows go via trigger
    this.driver.run(`DELETE FROM chunk_embeddings WHERE chunk_id = ?`, [id]);
    this.driver.run(`DELETE FROM entity_paragraphs WHERE chunk_id = ?`, [id]);
    if (this.vec) this.driver.run(`DELETE FROM chunks_vec WHERE rowid = ?`, [id]);
  }

  /** Deletes oldest-first until the table is back under the cap. Returns rows removed. */
  pruneChunks(): number {
    const over = this.chunkCount() - this.maxChunks;
    if (over <= 0) return 0;
    const victims = this.driver.all<IdRow>(
      `SELECT id FROM chunks ORDER BY ts ASC, id ASC LIMIT ?`,
      [over]
    );
    for (const v of victims) this.deleteChunk(v.id);
    return victims.length;
  }

  /** Stores the embedding in the fallback table always, and in vec0 when present. */
  setChunkEmbedding(chunkId: number, vec: Float32Array): void {
    if (vec.length !== this.dim) {
      throw new Error(`Expected ${this.dim}-dim vector, got ${vec.length}`);
    }
    const blob = floatsToBytes(vec);
    this.driver.run(
      `INSERT INTO chunk_embeddings(chunk_id, vec) VALUES (?, ?) ON CONFLICT(chunk_id) DO UPDATE SET vec = ?`,
      [chunkId, blob, blob]
    );
    if (this.vec) {
      this.driver.run(
        `INSERT INTO chunks_vec(rowid, embedding) VALUES (?, ?) ON CONFLICT(rowid) DO UPDATE SET embedding = ?`,
        [chunkId, blob, blob]
      );
    }
  }

  /** Keyword half of hybrid recall: chunk ids best-first, or [] when the query has no terms. */
  ftsSearch(query: string, limit: number): number[] {
    const match = buildFtsMatch(query);
    if (!match) return [];
    const rows = this.driver.all<IdRow>(
      `SELECT rowid AS id FROM chunks_fts WHERE chunks_fts MATCH ? ORDER BY rank LIMIT ?`,
      [match, Math.max(1, Math.floor(limit))]
    );
    return rows.map((r) => r.id);
  }

  /** Vector half of hybrid recall: chunk ids best-first (KNN or brute-force cosine). */
  vectorSearch(vec: Float32Array, limit: number): number[] {
    const k = Math.max(1, Math.floor(limit));
    if (this.vec) {
      const rows = this.driver.all<IdRow>(
        `SELECT rowid AS id FROM chunks_vec WHERE embedding MATCH ? AND k = ${k} ORDER BY distance`,
        [floatsToBytes(vec)]
      );
      return rows.map((r) => r.id);
    }
    const rows = this.driver.all<ChunkVecRow>(`SELECT chunk_id, vec FROM chunk_embeddings`);
    return rows
      .map((r) => ({ id: r.chunk_id, bytes: toBytes(r.vec) }))
      .filter((r) => r.bytes.byteLength === vec.length * 4)
      .map((r) => ({ id: r.id, rowVec: bytesToFloats(r.bytes) }))
      .map((r) => ({ id: r.id, sim: cosineSim(vec, r.rowVec) }))
      .sort((a, b) => b.sim - a.sim)
      .slice(0, k)
      .map((r) => r.id);
  }

  /**
   * Hybrid recall: FTS5 + vector ranks merged by reciprocal rank fusion, then
   * boosted by recency (newer chunks win ties). `text` drives keywords,
   * `vec` (when the embedder ran) drives vectors; either may carry the query
   * alone.
   */
  recall(opts: {
    text: string;
    vec?: Float32Array;
    limit?: number;
    kinds?: string[];
    recencyHalfLifeH?: number;
    now?: number;
  }): RecalledChunk[] {
    const limit = opts.limit ?? 5;
    // A kinds filter applies after fusion: filtered recall must consider every
    // chunk, otherwise the slice under-fills whenever non-matching kinds win
    // the overfetch window despite further matches existing.
    const overfetch = opts.kinds ? Math.max(this.chunkCount(), limit) : Math.max(limit * 4, 20);
    const lists: string[][] = [];
    const fts = this.ftsSearch(opts.text, overfetch);
    if (fts.length > 0) lists.push(fts.map(String));
    if (opts.vec) {
      const v = this.vectorSearch(opts.vec, overfetch);
      if (v.length > 0) lists.push(v.map(String));
    }
    if (lists.length === 0) return [];

    const fused = rrfFuse(lists);
    const ids = fused.map((f) => Number(f.id));
    const placeholders = ids.map(() => '?').join(',');
    const rows = this.driver.all<ChunkRow>(
      `SELECT * FROM chunks WHERE id IN (${placeholders})`,
      ids
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    const scoreById = new Map(fused.map((f) => [f.id, f.score]));
    const now = opts.now ?? Date.now();
    const halfLifeMs = (opts.recencyHalfLifeH ?? 72) * 3600_000;

    return ids
      .map((id) => ({ row: byId.get(id), base: scoreById.get(String(id)) ?? 0 }))
      .filter((c): c is { row: ChunkRow; base: number } => !!c.row)
      .filter((c) => !opts.kinds || opts.kinds.includes(c.row.kind))
      .map((c) => ({
        ...c.row,
        score: c.base * (1 + 0.5 * Math.exp(-Math.max(0, now - c.row.ts) / halfLifeMs)),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  // ---- Web-search cache ----

  getSearchCache(qhash: string, now?: number): SearchCacheRow | undefined {
    const row = firstRow<SearchCacheRow>(
      this.driver.all(`SELECT * FROM search_cache WHERE qhash = ?`, [qhash])
    );
    if (!row) return undefined;
    const t = now ?? Date.now();
    return row.fetched + row.ttl_s * 1000 >= t ? row : undefined;
  }

  /** Ignores TTL: airplane-mode fallback. Callers must label results stale. */
  getStaleSearchCache(qhash: string): SearchCacheRow | undefined {
    return firstRow<SearchCacheRow>(
      this.driver.all(`SELECT * FROM search_cache WHERE qhash = ?`, [qhash])
    );
  }

  putSearchCache(
    qhash: string,
    query: string,
    resultsJson: string,
    ttlS: number,
    now?: number
  ): void {
    const t = now ?? Date.now();
    this.driver.run(
      `INSERT INTO search_cache(qhash, query, results_json, fetched, ttl_s) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(qhash) DO UPDATE SET query = ?, results_json = ?, fetched = ?, ttl_s = ?`,
      [qhash, query, resultsJson, t, ttlS, query, resultsJson, t, ttlS]
    );
  }

  pruneSearchCache(now?: number): number {
    const t = now ?? Date.now();
    return this.driver.run(`DELETE FROM search_cache WHERE fetched + ttl_s * 1000 < ?`, [t])
      .changes;
  }

  /** Drops one corrupt web-search row so the next lookup refetches. Returns rows removed. */
  deleteSearchCache(qhash: string): number {
    return this.driver.run(`DELETE FROM search_cache WHERE qhash = ?`, [qhash]).changes;
  }

  /** Deletes every cached web result. Returns rows removed. */
  clearSearchCache(): number {
    return this.driver.run(`DELETE FROM search_cache`).changes;
  }

  /** Deletes every cached embedding. Returns rows removed. */
  clearEmbedCache(): number {
    return this.driver.run(`DELETE FROM embed_cache`).changes;
  }

  /** Deletes every cached semantic reply. Returns rows removed. */
  clearSemanticCache(): number {
    return this.driver.run(`DELETE FROM semantic_cache`).changes;
  }

  /** Row counts for the memory screen. */

  // ---- MRGraph (Native Graph RAG) ----

  upsertEntity(name: string, entityType = 'entity', vec?: Float32Array, ts?: number): number {
    const norm = normalizeQuery(name);
    const nameHash = hashText(norm);
    const now = ts ?? Date.now();
    const existing = firstRow<IdRow>(
      this.driver.all<IdRow>(`SELECT id FROM entities WHERE name_hash = ?`, [nameHash])
    );
    const blob = vec ? floatsToBytes(vec) : null;
    if (existing) {
      if (blob) {
        this.driver.run(`UPDATE entities SET entity_type = ?, embedding = ?, ts = ? WHERE id = ?`, [
          entityType,
          blob,
          now,
          existing.id,
        ]);
      } else {
        this.driver.run(`UPDATE entities SET entity_type = ?, ts = ? WHERE id = ?`, [
          entityType,
          now,
          existing.id,
        ]);
      }
      return existing.id;
    }
    const res = this.driver.run(
      `INSERT INTO entities(name, name_hash, entity_type, embedding, ts) VALUES (?, ?, ?, ?, ?)`,
      [norm, nameHash, entityType, blob, now]
    );
    return res.lastInsertRowid;
  }

  getEntity(name: string): EntityRow | undefined {
    const nameHash = hashText(normalizeQuery(name));
    return firstRow<EntityRow>(
      this.driver.all<EntityRow>(`SELECT * FROM entities WHERE name_hash = ?`, [nameHash])
    );
  }

  insertTriplet(
    subjectName: string,
    predicate: string,
    objectName: string,
    sourceMsgId: number | null = null,
    ts?: number
  ): number {
    const now = ts ?? Date.now();
    const subId = this.upsertEntity(subjectName, 'entity', undefined, now);
    const objId = this.upsertEntity(objectName, 'entity', undefined, now);
    const normPred = normalizeQuery(predicate);
    const existing = firstRow<IdRow>(
      this.driver.all<IdRow>(
        `SELECT id FROM triplets WHERE subject_id = ? AND predicate = ? AND object_id = ?`,
        [subId, normPred, objId]
      )
    );
    if (existing) return existing.id;
    const res = this.driver.run(
      `INSERT INTO triplets(subject_id, predicate, object_id, source_msg_id, ts) VALUES (?, ?, ?, ?, ?)`,
      [subId, normPred, objId, sourceMsgId, now]
    );
    return res.lastInsertRowid;
  }

  linkEntityToChunk(entityId: number, chunkId: number, provenanceScore = 1.0): void {
    this.driver.run(
      `INSERT INTO entity_paragraphs(entity_id, chunk_id, provenance_score) VALUES (?, ?, ?)
       ON CONFLICT(entity_id, chunk_id) DO UPDATE SET provenance_score = ?`,
      [entityId, chunkId, provenanceScore, provenanceScore]
    );
  }

  getTripletsForEntity(entityId: number): TripletDetail[] {
    interface JoinedTripletRow {
      id: number;
      subject: string;
      predicate: string;
      object: string;
      source_msg_id: number | null;
    }
    const rows = this.driver.all<JoinedTripletRow>(
      `SELECT t.id, s.name AS subject, t.predicate, o.name AS object, t.source_msg_id
       FROM triplets t
       JOIN entities s ON t.subject_id = s.id
       JOIN entities o ON t.object_id = o.id
       WHERE t.subject_id = ? OR t.object_id = ?`,
      [entityId, entityId]
    );
    return rows.map((r) => ({
      id: r.id,
      subject: r.subject,
      predicate: r.predicate,
      object: r.object,
      sourceMsgId: r.source_msg_id,
    }));
  }

  getGraphNeighborhood(entityNames: string[], limitChunks = 10): GraphNeighborhood {
    const seedIds: number[] = [];
    const seedEntities: EntityRow[] = [];
    for (const name of entityNames) {
      const ent = this.getEntity(name);
      if (ent) {
        seedIds.push(ent.id);
        seedEntities.push(ent);
      }
    }
    if (seedIds.length === 0) {
      return { entities: [], triplets: [], chunks: [] };
    }

    const placeholders = seedIds.map(() => '?').join(',');
    interface JoinedTripletRow {
      id: number;
      subject_id: number;
      subject: string;
      predicate: string;
      object_id: number;
      object: string;
      source_msg_id: number | null;
    }
    const tripRows = this.driver.all<JoinedTripletRow>(
      `SELECT t.id, t.subject_id, s.name AS subject, t.predicate, t.object_id, o.name AS object, t.source_msg_id
       FROM triplets t
       JOIN entities s ON t.subject_id = s.id
       JOIN entities o ON t.object_id = o.id
       WHERE t.subject_id IN (${placeholders}) OR t.object_id IN (${placeholders})`,
      [...seedIds, ...seedIds]
    );

    const neighborEntityIds = new Set<number>(seedIds);
    const triplets: TripletDetail[] = [];
    for (const r of tripRows) {
      neighborEntityIds.add(r.subject_id);
      neighborEntityIds.add(r.object_id);
      triplets.push({
        id: r.id,
        subject: r.subject,
        predicate: r.predicate,
        object: r.object,
        sourceMsgId: r.source_msg_id,
      });
    }

    const allEntityIds = Array.from(neighborEntityIds);
    const entPlaceholders = allEntityIds.map(() => '?').join(',');
    const entities = this.driver.all<EntityRow>(
      `SELECT * FROM entities WHERE id IN (${entPlaceholders})`,
      allEntityIds
    );

    interface ChunkWithScore extends ChunkRow {
      provenance_score: number;
    }
    const chunkRows = this.driver.all<ChunkWithScore>(
      `SELECT c.*, ep.provenance_score
       FROM chunks c
       JOIN entity_paragraphs ep ON c.id = ep.chunk_id
       WHERE ep.entity_id IN (${entPlaceholders})
       ORDER BY ep.provenance_score DESC, c.ts DESC
       LIMIT ?`,
      [...allEntityIds, limitChunks]
    );

    const chunks: RecalledChunk[] = chunkRows.map((c) => ({
      id: c.id,
      kind: c.kind,
      ref_id: c.ref_id,
      text: c.text,
      ts: c.ts,
      score: c.provenance_score,
    }));

    return { entities, triplets, chunks };
  }

  upsertEntityCluster(
    name: string,
    summaryText?: string,
    centroidVec?: Float32Array,
    ts?: number
  ): number {
    const now = ts ?? Date.now();
    const blob = centroidVec ? floatsToBytes(centroidVec) : null;
    const norm = normalizeQuery(name);
    const existing = firstRow<IdRow>(
      this.driver.all<IdRow>(`SELECT id FROM entity_clusters WHERE name = ?`, [norm])
    );
    if (existing) {
      this.driver.run(
        `UPDATE entity_clusters SET summary_text = COALESCE(?, summary_text), centroid_vec = COALESCE(?, centroid_vec), ts = ? WHERE id = ?`,
        [summaryText ?? null, blob, now, existing.id]
      );
      return existing.id;
    }
    const res = this.driver.run(
      `INSERT INTO entity_clusters(name, centroid_vec, summary_text, ts) VALUES (?, ?, ?, ?)`,
      [norm, blob, summaryText ?? null, now]
    );
    return res.lastInsertRowid;
  }

  /**
   * Bounds the MRGraph tables: oldest-first caps on triplets, entities and
   * links, plus dangling references left behind by the caps (triplets
   * pointing at pruned entities, links pointing at pruned chunks/entities).
   * Returns rows removed per table.
   */
  pruneGraph(opts: { maxEntities?: number; maxTriplets?: number; maxLinks?: number } = {}): {
    entities: number;
    triplets: number;
    links: number;
  } {
    const maxEntities = Math.max(0, Math.floor(opts.maxEntities ?? MAX_ENTITIES));
    const maxTriplets = Math.max(0, Math.floor(opts.maxTriplets ?? MAX_TRIPLETS));
    const maxLinks = Math.max(0, Math.floor(opts.maxLinks ?? MAX_ENTITY_LINKS));
    const triplets = this.driver.run(
      `DELETE FROM triplets WHERE id NOT IN (
         SELECT id FROM triplets ORDER BY ts DESC, id DESC LIMIT ?
       )`,
      [maxTriplets]
    ).changes;
    const entities = this.driver.run(
      `DELETE FROM entities WHERE id NOT IN (
         SELECT id FROM entities ORDER BY ts DESC, id DESC LIMIT ?
       )`,
      [maxEntities]
    ).changes;
    const danglingTriplets = this.driver.run(
      `DELETE FROM triplets WHERE subject_id NOT IN (SELECT id FROM entities)
       OR object_id NOT IN (SELECT id FROM entities)`
    ).changes;
    const links =
      this.driver.run(
        `DELETE FROM entity_paragraphs WHERE entity_id NOT IN (SELECT id FROM entities)
         OR chunk_id NOT IN (SELECT id FROM chunks)`
      ).changes +
      this.driver.run(
        `DELETE FROM entity_paragraphs WHERE rowid NOT IN (
           SELECT rowid FROM entity_paragraphs ORDER BY rowid DESC LIMIT ?
         )`,
        [maxLinks]
      ).changes;
    return { entities, triplets: triplets + danglingTriplets, links };
  }

  graphStats(): GraphStats {
    const count = (table: string): number =>
      firstRow<CountRow>(this.driver.all<CountRow>(`SELECT COUNT(*) AS n FROM ${table}`))?.n ?? 0;
    return {
      entities: count('entities'),
      triplets: count('triplets'),
      entityParagraphs: count('entity_paragraphs'),
      entityClusters: count('entity_clusters'),
    };
  }

  stats(): MemoryStats {
    const count = (table: string): number =>
      firstRow<CountRow>(this.driver.all<CountRow>(`SELECT COUNT(*) AS n FROM ${table}`))?.n ?? 0;
    return {
      messages: count('messages'),
      chunks: count('chunks'),
      facts: count('facts'),
      searchCache: count('search_cache'),
      embedCache: count('embed_cache'),
      semanticCache: count('semantic_cache'),
    };
  }

  // ---- Embedding cache (LRU, no expiry) ----

  getEmbedding(texthash: string, now?: number): Float32Array | undefined {
    const row = firstRow<BlobRow>(
      this.driver.all<BlobRow>(`SELECT vec FROM embed_cache WHERE texthash = ?`, [texthash])
    );
    if (!row) return undefined;
    this.driver.run(`UPDATE embed_cache SET last_used = ? WHERE texthash = ?`, [
      now ?? Date.now(),
      texthash,
    ]);
    return bytesToFloats(toBytes(row.vec));
  }

  putEmbedding(texthash: string, vec: Float32Array, now?: number): void {
    const t = now ?? Date.now();
    const blob = floatsToBytes(vec);
    this.driver.run(
      `INSERT INTO embed_cache(texthash, vec, last_used) VALUES (?, ?, ?)
       ON CONFLICT(texthash) DO UPDATE SET vec = ?, last_used = ?`,
      [texthash, blob, t, blob, t]
    );
    if (this.embedCacheSize() > MAX_EMBED_CACHE_ROWS) {
      this.driver.run(
        `DELETE FROM embed_cache WHERE texthash NOT IN (
           SELECT texthash FROM embed_cache ORDER BY last_used DESC, texthash ASC LIMIT ?
         )`,
        [MAX_EMBED_CACHE_ROWS]
      );
    }
  }

  embedCacheSize(): number {
    return (
      firstRow<CountRow>(this.driver.all<CountRow>(`SELECT COUNT(*) AS n FROM embed_cache`))?.n ?? 0
    );
  }

  // ---- Semantic response cache ----

  putSemanticReply(opts: {
    qhash: string;
    query: string;
    intent: string;
    embedding: Float32Array;
    reply: string;
    now?: number;
  }): void {
    // One row per normalized question: a repeat refreshes the reply instead
    // of filling the cap with identical rows.
    this.driver.run(`DELETE FROM semantic_cache WHERE qhash = ?`, [opts.qhash]);
    this.driver.run(
      `INSERT INTO semantic_cache(qhash, query, intent, embedding, reply, created) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        opts.qhash,
        opts.query,
        opts.intent,
        floatsToBytes(opts.embedding),
        opts.reply,
        opts.now ?? Date.now(),
      ]
    );
    const size =
      firstRow<CountRow>(this.driver.all<CountRow>(`SELECT COUNT(*) AS n FROM semantic_cache`))
        ?.n ?? 0;
    if (size > MAX_SEMANTIC_CACHE_ROWS) {
      this.driver.run(
        `DELETE FROM semantic_cache WHERE id NOT IN (
           SELECT id FROM semantic_cache ORDER BY created DESC, id DESC LIMIT ?
         )`,
        [MAX_SEMANTIC_CACHE_ROWS]
      );
    }
  }

  /**
   * Best past reply whose question embedding is within `threshold` (cosine)
   * and younger than `maxAgeS`. Time-sensitive intents must never call this —
   * enforced one layer up in `pipeline.ts`, which knows the intent.
   */
  findSemanticReply(
    embedding: Float32Array,
    threshold: number,
    maxAgeS: number,
    now?: number
  ): SemanticHit | undefined {
    const t = now ?? Date.now();
    const rows = this.driver.all<SemanticRow>(
      `SELECT query, embedding, reply FROM semantic_cache WHERE created + ? * 1000 >= ? ORDER BY created DESC LIMIT ?`,
      [maxAgeS, t, MAX_SEMANTIC_CACHE_ROWS]
    );
    let best: SemanticHit | undefined;
    for (const r of rows) {
      const bytes = toBytes(r.embedding);
      if (bytes.byteLength !== embedding.length * 4) continue; // stale-width row
      const sim = cosineSim(embedding, bytesToFloats(bytes));
      if (sim >= threshold && (!best || sim > best.similarity)) {
        best = { reply: r.reply, query: r.query, similarity: sim };
      }
    }
    return best;
  }

  close(): void {
    this.driver.close();
  }
}
