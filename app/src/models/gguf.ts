import * as FileSystem from 'expo-file-system/legacy';
import { probe, probeFail } from '../logging/probes';

/**
 * Custom GGUF weights must live in persistent app storage. They used to be
 * registered with the document picker's `copyToCacheDirectory` URI, which the
 * OS can evict at any time — silently orphaning the registered model. New
 * imports are copied into the document dir below; `migrateCachedCustomModels`
 * moves pre-existing cache registrations there.
 */

export const GGUF_DIR_NAME = 'gguf-models';

/** Persistent home for imported GGUF weights; null when storage is unavailable. */
export function persistentGgufDir(documentDirectory: string | null | undefined): string | null {
  if (!documentDirectory) return null;
  const base = documentDirectory.endsWith('/') ? documentDirectory : `${documentDirectory}/`;
  return `${base}${GGUF_DIR_NAME}/`;
}

/** Durable destination URI for an imported file name. */
export function persistentGgufUri(
  documentDirectory: string | null | undefined,
  fileName: string
): string | null {
  const dir = persistentGgufDir(documentDirectory);
  if (!dir) return null;
  const base = fileName.split('/').pop() || 'model.gguf';
  return `${dir}${Date.now()}-${base}`;
}

/** True when a registered URI sits in an OS-evictable cache location. */
export function isEvictableCacheUri(
  uri: string,
  cacheDirectory: string | null | undefined
): boolean {
  if (uri.startsWith('content://')) return false;
  if (cacheDirectory && uri.startsWith(cacheDirectory)) return true;
  return /\/caches?\//i.test(uri);
}

/**
 * Copies a picked file into the persistent GGUF dir and removes the picker's
 * cache copy. Returns the durable URI to register.
 */
export async function importGgufFile(sourceUri: string, fileName: string): Promise<string> {
  try {
    const dir = persistentGgufDir(FileSystem.documentDirectory);
    const dest = persistentGgufUri(FileSystem.documentDirectory, fileName);
    if (!dir || !dest) throw new Error('Storage is not available on this device.');
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    await FileSystem.copyAsync({ from: sourceUri, to: dest });
    await FileSystem.deleteAsync(sourceUri, { idempotent: true }).catch(() => undefined);
    probe('models.gguf-import', true, fileName.slice(0, 60));
    return dest;
  } catch (e) {
    probeFail('models.gguf-import', e);
    throw e;
  }
}

export interface CustomModelRef {
  id: string;
  uri: string;
}

/**
 * Moves cache-registered custom models into the persistent GGUF dir. Returns
 * the new URIs (caller writes them back to the store) and the entries whose
 * files were already evicted (caller warns to re-import). Entries already
 * persistent, and moves that fail midway, are left untouched — migration runs
 * on every Models-screen mount until nothing remains.
 */
export async function migrateCachedCustomModels(models: CustomModelRef[]): Promise<{
  moved: { id: string; uri: string }[];
  missing: CustomModelRef[];
}> {
  const moved: { id: string; uri: string }[] = [];
  const missing: CustomModelRef[] = [];
  for (const m of models) {
    if (!isEvictableCacheUri(m.uri, FileSystem.cacheDirectory)) continue;
    const info = await FileSystem.getInfoAsync(m.uri).catch(() => null);
    if (!info || !info.exists) {
      missing.push(m);
      continue;
    }
    try {
      const dest = await importGgufFile(m.uri, m.uri.split('/').pop() || 'model.gguf');
      moved.push({ id: m.id, uri: dest });
    } catch {
      // Leave it: the cache copy may still load, and we retry next mount.
    }
  }
  probe('models.gguf-migrated', true, `${moved.length} moved/${missing.length} missing`);
  return { moved, missing };
}

/**
 * Best-effort removal of a custom model's weights. Only touches URIs inside
 * this app's own document/cache dirs — never an arbitrary user path.
 */
export async function deleteGgufFile(uri: string): Promise<void> {
  const doc = FileSystem.documentDirectory;
  const owned = (doc && uri.startsWith(doc)) || isEvictableCacheUri(uri, FileSystem.cacheDirectory);
  if (!owned) return;
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  probe('models.gguf-delete');
}
