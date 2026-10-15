/**
 * Shared on-device memory database (op-sqlite). Lazy and null-safe: builds
 * without the native module (Expo Go, jest) get null and keep working with
 * MMKV-only state. Tests always construct their own `MemoryDb` over the
 * better-sqlite3 driver instead of touching this singleton.
 */

import { MemoryDb } from './store';
import { OpSqliteDriver, openOpSqliteDb } from './driver';
import { DEFAULT_VECTOR_DIM } from './sql';

let instance: MemoryDb | null | undefined;

export function getMemoryDb(): MemoryDb | null {
  if (instance !== undefined) return instance;
  try {
    const raw = openOpSqliteDb();
    if (!raw) {
      instance = null;
      return null;
    }
    const db = new MemoryDb(new OpSqliteDriver(raw), { vectorDim: DEFAULT_VECTOR_DIM });
    db.init();
    instance = db;
  } catch {
    instance = null;
  }
  return instance;
}

export function closeMemoryDb(): void {
  if (instance) {
    try {
      instance.close();
    } catch {
      // Closing is best-effort.
    }
  }
  instance = undefined;
}
