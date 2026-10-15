/**
 * jest-only SqlDriver over better-sqlite3 (a devDependency — never imported
 * by app code, so it is never bundled). Lets the memory store's real SQL,
 * including real FTS5, run in tests. The `vec0` module is absent here just
 * like on a stock device build, so tests also exercise the BLOB fallback
 * vector path.
 */

import { RunResult, SqlDriver, SqlParam } from '../driver';

function normalizeParam(p: SqlParam): unknown {
  if (p instanceof Uint8Array) {
    // better-sqlite3 binds Buffer, not Uint8Array views. Reached via
    // globalThis so this file needs no node typings.
    const Buf = (globalThis as Record<string, any>).Buffer;
    return Buf.from(p.buffer, p.byteOffset, p.byteLength);
  }
  return p;
}

/** `:memory:` better-sqlite3 driver. Each instance is an isolated database. */
export function openTestDriver(): SqlDriver {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require('better-sqlite3') as new (path: string) => any;
  const db = new Database(':memory:');
  return new (class implements SqlDriver {
    readonly name = 'better-sqlite3' as const;
    run(sql: string, params: SqlParam[] = []): RunResult {
      const info = db.prepare(sql).run(...params.map(normalizeParam));
      return {
        lastInsertRowid: Number(info.lastInsertRowid ?? 0),
        changes: Number(info.changes ?? 0),
      };
    }
    all<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): T[] {
      return db.prepare(sql).all(...params.map(normalizeParam)) as T[];
    }
    close(): void {
      db.close();
    }
  })();
}
