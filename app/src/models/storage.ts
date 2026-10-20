/**
 * Model storage helpers: free-space readout and deleting cached weights.
 *
 * Modules are imported statically. An earlier version looked them up at
 * runtime via `globalThis.require(name)`, but Metro never defines a global
 * `require` (only `__r`, keyed by numeric module id), so every lookup returned
 * null and all of these features silently reported "unavailable".
 */
import { Platform } from 'react-native';
import RNBlobUtil from 'react-native-blob-util';
import * as FileSystem from 'expo-file-system/legacy';
import { cacheEntryMatches, cachePrefixFor, collectRemoteUrls } from './cachePaths';

/**
 * Mirrors react-native-executorch's RNE_DIRECTORY exactly (see cachePaths.ts):
 * persistent DocumentDir (iOS) / external files dir with DocumentDir fallback
 * (Android) — not the cache dir, so the OS never evicts weights and delete
 * always finds them.
 */
function executorchCacheDir(): string {
  const dirs = RNBlobUtil.fs.dirs as { SDCardDir?: string; DocumentDir: string };
  const base = Platform.OS === 'android' ? dirs.SDCardDir || dirs.DocumentDir : dirs.DocumentDir;
  return `${base}/react-native-executorch`;
}

/** Suffixes the fetcher gives in-progress transfers (see fetcher.js). */
const PARTIAL_SUFFIXES = ['.partial', '.chunk', '.downloading'];

/** Entries of the resource dir belonging to `config`'s remote URLs. */
async function matchingEntries(
  config: unknown,
  partialsOnly: boolean
): Promise<{ dir: string; names: string[] }> {
  const dir = executorchCacheDir();
  if (!(await RNBlobUtil.fs.isDir(dir))) return { dir, names: [] };
  const prefixes = collectRemoteUrls(config).map(cachePrefixFor);
  if (prefixes.length === 0) return { dir, names: [] };
  const entries = await RNBlobUtil.fs.ls(dir);
  const names = entries.filter(
    (name) =>
      cacheEntryMatches(prefixes, name) &&
      (!partialsOnly || PARTIAL_SUFFIXES.some((s) => name.endsWith(s)))
  );
  return { dir, names };
}

/**
 * Deletes every cached file (complete or partial) for the remote URLs in a
 * model config. Returns how many files were removed.
 */
export async function deleteModelFiles(config: unknown): Promise<number> {
  const { dir, names } = await matchingEntries(config, false);
  await Promise.all(names.map((name) => RNBlobUtil.fs.unlink(`${dir}/${name}`)));
  return names.length;
}

/**
 * Deletes only in-progress transfer files (`.partial`/`.chunk`/`.downloading`)
 * for a model config, leaving complete weights untouched. Used by cancel: a
 * transfer that finished in the abort race window keeps its files.
 */
export async function deletePartialModelFiles(config: unknown): Promise<number> {
  const { dir, names } = await matchingEntries(config, true);
  await Promise.all(names.map((name) => RNBlobUtil.fs.unlink(`${dir}/${name}`)));
  return names.length;
}

/** True while any in-progress transfer file for `config` still exists. */
export async function hasPartialModelFiles(config: unknown): Promise<boolean> {
  return (await matchingEntries(config, true)).names.length > 0;
}

export interface DiskSpace {
  freeBytes: number;
  totalBytes: number;
}

/** Device free/total storage; null when the platform can't report it. */
export async function getDiskSpace(): Promise<DiskSpace | null> {
  try {
    const [freeBytes, totalBytes] = await Promise.all([
      FileSystem.getFreeDiskStorageAsync(),
      FileSystem.getTotalDiskCapacityAsync(),
    ]);
    return { freeBytes, totalBytes };
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}
