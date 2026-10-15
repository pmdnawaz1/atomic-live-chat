/**
 * SQLite schema for the on-device memory store (new-tech.md "Memory and
 * context"). One file, three memory tiers (recent turns + rolling summary,
 * durable facts, semantic chunks) plus the web-search, embedding and semantic
 * caches.
 *
 * Two deliberate deviations from the plan's sketch, both required to make the
 * described behavior work:
 * - `embed_cache` gains a `last_used` column: LRU eviction needs recency.
 * - `chunk_embeddings` mirrors vector storage as plain BLOBs. It is the
 *   fallback when the `vec0` module is unavailable (op-sqlite does not bundle
 *   sqlite-vec; see `store.ts`), and brute-force scans it — the table is
 *   capped, so scans stay fast.
 */

/** Default embedding width. EmbeddingGemma supports 128–768; 256 is the plan's starting suggestion. */
export const DEFAULT_VECTOR_DIM = 256;

/** Cap on the chunks table: brute-force fallback scans stay fast, storage stays bounded. */
export const MAX_CHUNKS = 5000;

/** Cap on cached query embeddings (LRU) and semantic replies (oldest-first). */
export const MAX_EMBED_CACHE_ROWS = 2000;
export const MAX_SEMANTIC_CACHE_ROWS = 200;

/**
 * One statement per entry — drivers execute a single statement per call, and
 * this keeps op-sqlite and better-sqlite3 behavior identical.
 */
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS messages(
    id INTEGER PRIMARY KEY,
    session_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    ts INTEGER NOT NULL,
    tokens INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, id)`,
  `CREATE TABLE IF NOT EXISTS summaries(
    session_id TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    covers_upto_msg INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS facts(
    id INTEGER PRIMARY KEY,
    key TEXT UNIQUE NOT NULL,
    value TEXT NOT NULL,
    source_msg INTEGER,
    updated INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chunks(
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    ref_id INTEGER,
    text TEXT NOT NULL,
    ts INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chunks_kind_ts ON chunks(kind, ts)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(text, content='chunks', content_rowid='id')`,
  `CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
     INSERT INTO chunks_fts(rowid, text) VALUES (new.id, new.text);
   END`,
  `CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
     INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES('delete', old.id, old.text);
   END`,
  `CREATE TRIGGER IF NOT EXISTS chunks_au AFTER UPDATE ON chunks BEGIN
     INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES('delete', old.id, old.text);
     INSERT INTO chunks_fts(rowid, text) VALUES (new.id, new.text);
   END`,
  `CREATE TABLE IF NOT EXISTS search_cache(
    qhash TEXT PRIMARY KEY,
    query TEXT NOT NULL,
    results_json TEXT NOT NULL,
    fetched INTEGER NOT NULL,
    ttl_s INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS embed_cache(
    texthash TEXT PRIMARY KEY,
    vec BLOB NOT NULL,
    last_used INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chunk_embeddings(
    chunk_id INTEGER PRIMARY KEY,
    vec BLOB NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS semantic_cache(
    id INTEGER PRIMARY KEY,
    qhash TEXT NOT NULL,
    query TEXT NOT NULL,
    intent TEXT NOT NULL,
    embedding BLOB NOT NULL,
    reply TEXT NOT NULL,
    created INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_semantic_created ON semantic_cache(created)`,
  `CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
];

export const SCHEMA_VERSION = 1;

export function vecTableStatement(dim: number): string {
  return `CREATE VIRTUAL TABLE chunks_vec USING vec0(embedding float[${dim}])`;
}
