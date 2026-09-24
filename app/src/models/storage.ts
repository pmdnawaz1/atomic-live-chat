/**
 * Model storage helpers. The exact download-cache API surface of
 * react-native-executorch drifts across versions, so everything here goes
 * through guarded runtime probes: unavailable pieces resolve to null and the
 * UI hides them, instead of crashing or breaking typecheck against a version
 * whose types we haven't verified.
 */

function tryRequire(id: string): unknown {
  try {
    const r = (globalThis as unknown as { require?: (name: string) => unknown }).require;
    return r ? r(id) : null;
  } catch {
    return null;
  }
}

const MODEL_FILE_RE = /\.(pte|bin|gguf|onnx|pt|pth)(\?|$)/i;

/** Collects downloadable weight/config URLs hidden inside a catalog config object. */
export function collectModelFileUrls(config: unknown): string[] {
  const urls = new Set<string>();
  const visit = (value: unknown) => {
    if (typeof value === 'string') {
      if (MODEL_FILE_RE.test(value) || value.includes('huggingface')) urls.add(value);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value && typeof value === 'object') {
      Object.values(value as Record<string, unknown>).forEach(visit);
    }
  };
  visit(config);
  return [...urls];
}

interface ResourceFetcherLike {
  deleteResources?: (...sources: string[]) => Promise<unknown>;
  pauseFetching?: (...sources: string[]) => Promise<unknown>;
  resumeFetching?: (...sources: string[]) => Promise<unknown>;
  cancelFetching?: (...sources: string[]) => Promise<unknown>;
}

function getFetcher(): ResourceFetcherLike | null {
  try {
    const mod = tryRequire('react-native-executorch') as Record<string, unknown> | null;
    const extra = tryRequire('react-native-executorch-expo-resource-fetcher') as Record<
      string,
      unknown
    > | null;
    const candidate =
      mod?.ResourceFetcher ?? mod?.ExpoResourceFetcher ?? extra?.ExpoResourceFetcher ?? null;
    if (candidate && typeof candidate === 'object') return candidate as ResourceFetcherLike;
    return null;
  } catch {
    return null;
  }
}

/** Capabilities actually present at runtime (all false when unverifiable). */
export async function probeDownloadCapabilities(urls: string[]): Promise<{
  canDelete: boolean;
  canPause: boolean;
  canResume: boolean;
  canCancel: boolean;
}> {
  const fetcher = getFetcher();
  void urls;
  return {
    canDelete: typeof fetcher?.deleteResources === 'function',
    canPause: typeof fetcher?.pauseFetching === 'function',
    canResume: typeof fetcher?.resumeFetching === 'function',
    canCancel: typeof fetcher?.cancelFetching === 'function',
  };
}

export async function deleteModelFiles(urls: string[]): Promise<void> {
  const fetcher = getFetcher();
  if (typeof fetcher?.deleteResources !== 'function' || urls.length === 0) {
    throw new Error('Delete is not available for this model.');
  }
  await fetcher.deleteResources(...urls);
}

export async function pauseModelFetch(urls: string[]): Promise<void> {
  const fetcher = getFetcher();
  if (typeof fetcher?.pauseFetching !== 'function') throw new Error('Pause is not available.');
  await fetcher.pauseFetching(...urls);
}

export async function resumeModelFetch(urls: string[]): Promise<void> {
  const fetcher = getFetcher();
  if (typeof fetcher?.resumeFetching !== 'function') throw new Error('Resume is not available.');
  await fetcher.resumeFetching(...urls);
}

export async function cancelModelFetch(urls: string[]): Promise<void> {
  const fetcher = getFetcher();
  if (typeof fetcher?.cancelFetching !== 'function') throw new Error('Cancel is not available.');
  await fetcher.cancelFetching(...urls);
}

export interface DiskSpace {
  freeBytes: number;
  totalBytes: number;
}

/** Device free/total storage; null when the file-system module can't report it. */
export async function getDiskSpace(): Promise<DiskSpace | null> {
  try {
    const FS = tryRequire('expo-file-system/legacy') as {
      getFreeDiskStorageAsync?: () => Promise<number>;
      getTotalDiskCapacityAsync?: () => Promise<number>;
    } | null;
    if (typeof FS?.getFreeDiskStorageAsync !== 'function') return null;
    const freeBytes = await FS.getFreeDiskStorageAsync();
    const totalBytes =
      typeof FS?.getTotalDiskCapacityAsync === 'function'
        ? await FS.getTotalDiskCapacityAsync()
        : 0;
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
    unit++;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}
