/**
 * `fetch` with a hard deadline covering headers *and* body. Without it one
 * slow search provider or page left the reply waiting forever on the
 * "thinking" indicator. The timer survives until the body is consumed (a slow
 * body still aborts), then releases — never firing mid-read on success.
 */
export function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const done = () => clearTimeout(timer);
  const timeoutError = () =>
    new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s: ${new URL(url).hostname}`);
  return fetch(url, { ...init, signal: controller.signal }).then(
    (response) => {
      // Keep the deadline through the body read, but release it once the body
      // settles: an unconsumed timer would fire abort mid-read and break
      // large response.text() calls.
      const record = response as unknown as Record<string, unknown>;
      for (const method of ['text', 'json', 'blob', 'arrayBuffer'] as const) {
        const original = record[method];
        if (typeof original !== 'function') continue;
        const bound = (original as () => Promise<unknown>).bind(response);
        record[method] = async () => {
          try {
            return await bound();
          } catch (err: unknown) {
            if (controller.signal.aborted) throw timeoutError();
            throw err;
          } finally {
            done();
          }
        };
      }
      return response;
    },
    (err: unknown) => {
      done();
      if (controller.signal.aborted) throw timeoutError();
      throw err;
    }
  );
}
