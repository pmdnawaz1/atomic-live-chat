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
import { cachePrefixFor, collectRemoteUrls } from './cachePaths';

export { collectModelFileUrls, collectRemoteUrls } from './cachePaths';

/** Mirrors react-native-executorch's RNE_DIRECTORY (see cachePaths.ts). */
function executorchCacheDir(): string {
  const dirs = RNBlobUtil.fs.dirs as { SDCardDir?: string; DocumentDir: string };
  const base = Platform.OS === 'android' ? dirs.SDCardDir || dirs.DocumentDir : dirs.DocumentDir;
  return `${base}/react-native-executorch`;
}

/**
 * Deletes every cached file (complete or partial) for the remote URLs in a
 * model config. Returns how many files were removed.
 */
export async function deleteModelFiles(config: unknown): Promise<number> {
  const dir = executorchCacheDir();
  if (!(await RNBlobUtil.fs.isDir(dir))) return 0;
  const prefixes = collectRemoteUrls(config).map(cachePrefixFor);
  if (prefixes.length === 0) return 0;
  const entries = await RNBlobUtil.fs.ls(dir);
  const doomed = entries.filter((name) => prefixes.some((p) => name.startsWith(p)));
  await Promise.all(doomed.map((name) => RNBlobUtil.fs.unlink(`${dir}/${name}`)));
  return doomed.length;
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
