/**
 * Minimal synchronous SQL interface the memory store is written against.
 * Two implementations:
 * - `OpSqliteDriver` — on-device, via @op-engineering/op-sqlite (lazy
 *   require, same defensive pattern as `llm/llamaEngine.ts`).
 * - better-sqlite3 driver in `__testutil__/betterSqlite3Driver.ts` — jest
 *   only, so the same SQL (including real FTS5) runs in tests.
 *
 * Everything is synchronous: local SQLite ops are sub-millisecond to a few
 * milliseconds, and a sync store keeps the pipeline and tests simple.
 * op-sqlite's `executeSync` blocks the JS thread, so callers must keep
 * single calls small (bounded LIMITs, capped tables) and run write-back
 * off the interaction path (see `background.ts`).
 */

export type SqlParam = string | number | null | Uint8Array;

export interface RunResult {
  lastInsertRowid: number;
  changes: number;
}

export interface SqlDriver {
  readonly name: 'op-sqlite' | 'better-sqlite3';
  /** Single statement, no result rows expected. */
  run(sql: string, params?: SqlParam[]): RunResult;
  /** Single SELECT-style statement. */
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): T[];
  close(): void;
}

export function firstRow<T>(rows: T[]): T | undefined {
  return rows.length > 0 ? rows[0] : undefined;
}

/**
 * Normalizes whatever a driver returns for a BLOB column into a fresh
 * Uint8Array. Drivers disagree on the shape (Buffer, Uint8Array, ArrayBuffer,
 * DataView, plain number arrays), so every view/array shape is accepted —
 * only genuinely non-binary values throw.
 */
export function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer) {
    return new Uint8Array(value);
  }
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (Array.isArray(value)) return Uint8Array.from(value);
  throw new Error(`Expected a BLOB column, got ${typeof value}`);
}

type OpSqliteDb = {
  executeSync: (
    query: string,
    params?: unknown[]
  ) => { insertId?: number; rowsAffected: number; rows: Record<string, unknown>[] };
  close: () => void;
};

let cachedModule: Record<string, any> | null | undefined;

/** Lazy op-sqlite access. Null when the native module is missing (e.g. jest, Expo Go). */
function getOpSqliteModule(): Record<string, any> | null {
  if (cachedModule !== undefined) return cachedModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@op-engineering/op-sqlite') as unknown;
    cachedModule = mod && typeof mod === 'object' ? (mod as Record<string, any>) : null;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

export function isOpSqliteAvailable(): boolean {
  const mod = getOpSqliteModule();
  if (!mod) return false;
  return typeof mod.open === 'function' || typeof mod.default?.open === 'function';
}

/**
 * Opens (creating) the on-device memory database. Returns null when op-sqlite
 * is unavailable so the caller can fall back (tests use better-sqlite3;
 * the app keeps working with MMKV-only state until a dev-client build).
 */
export function openOpSqliteDb(name = 'personal-smart-ai.sqlite'): OpSqliteDb | null {
  const mod = getOpSqliteModule();
  if (!mod) return null;
  const open = mod.open ?? mod.default?.open;
  if (typeof open !== 'function') return null;
  try {
    return open({ name }) as OpSqliteDb;
  } catch {
    return null;
  }
}

export class OpSqliteDriver implements SqlDriver {
  readonly name = 'op-sqlite' as const;
  private db: OpSqliteDb;

  constructor(db: OpSqliteDb) {
    this.db = db;
  }

  run(sql: string, params: SqlParam[] = []): RunResult {
    const res = this.db.executeSync(sql, params as unknown[]);
    return { lastInsertRowid: res.insertId ?? 0, changes: res.rowsAffected ?? 0 };
  }

  all<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): T[] {
    const res = this.db.executeSync(sql, params as unknown[]);
    return (res.rows ?? []) as T[];
  }

  close(): void {
    this.db.close();
  }
}
