/**
 * Pure helpers mirroring react-native-executorch's download cache layout
 * (lib/module/fetcher/fetcher.js → `cachePathFor`): every remote file lands at
 * `<cacheDir>/react-native-executorch/<djb2(urlWithoutQuery)>_<basename>`,
 * plus in-progress partial/chunk files sharing that same prefix. The library
 * exposes no delete API, so this is how we free space — keep it in sync if the
 * library changes its layout.
 */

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

/** Every remote http(s) URL inside a config — what the fetcher actually downloads. */
export function collectRemoteUrls(config: unknown): string[] {
  const urls = new Set<string>();
  const visit = (value: unknown) => {
    if (typeof value === 'string') {
      if (/^https?:\/\//.test(value)) urls.add(value);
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

/** Same djb2 variant the library uses for cache keys. */
export function djb2(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = (((h << 5) + h) ^ s.charCodeAt(i)) >>> 0;
  }
  return h;
}

/** File-name prefix of a URL's cached copy (and its partial/chunk siblings). */
export function cachePrefixFor(url: string): string {
  const urlWithoutQuery = url.split('?')[0]!;
  const basename = urlWithoutQuery.split('/').pop() || 'model';
  return `${djb2(urlWithoutQuery)}_${basename}`;
}
