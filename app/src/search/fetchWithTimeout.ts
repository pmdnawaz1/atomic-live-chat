/**
 * `fetch` with a hard deadline covering headers *and* body. Without it one
 * slow search provider or page left the reply waiting forever on the
 * "thinking" indicator. The timer is intentionally not cleared once headers
 * arrive — the caller still has to read the body, and aborting an already
 * consumed response is a no-op.
 */
export function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...init, signal: controller.signal }).catch((err: unknown) => {
    clearTimeout(timer);
    if (controller.signal.aborted) {
      throw new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s: ${new URL(url).hostname}`);
    }
    throw err;
  });
}
