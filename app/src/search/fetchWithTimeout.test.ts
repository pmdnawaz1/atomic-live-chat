import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fetchWithTimeout, isAbortError, newAbortError } from './fetchWithTimeout';

describe('fetchWithTimeout', () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it('releases its timer once the body is consumed', async () => {
    jest.useFakeTimers();
    global.fetch = (async () => ({
      ok: true,
      status: 200,
      text: async () => 'hello',
    })) as unknown as typeof fetch;
    const response = await fetchWithTimeout('https://x.test/', {}, 5000);
    await response.text();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('rejects a hanging fetch with a timeout error', async () => {
    jest.useFakeTimers();
    global.fetch = (async (_url: unknown, init?: { signal?: AbortSignal }) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }) as unknown as typeof fetch;
    const pending = fetchWithTimeout('https://x.test/slow', {}, 1000);
    const assertion = expect(pending).rejects.toThrow('Timed out after 1s: x.test');
    await jest.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('aborts a slow body read with a timeout error', async () => {
    jest.useFakeTimers();
    let signal: AbortSignal | undefined;
    global.fetch = (async (_url: unknown, init?: { signal?: AbortSignal }) => {
      signal = init?.signal;
      return {
        ok: true,
        status: 200,
        text: () =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(new Error('body aborted')));
          }),
      };
    }) as unknown as typeof fetch;
    const response = await fetchWithTimeout('https://x.test/body', {}, 1000);
    const assertion = expect(response.text()).rejects.toThrow('Timed out after 1s: x.test');
    await jest.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('rejects with AbortError (not a timeout) when an external signal aborts', async () => {
    jest.useFakeTimers();
    global.fetch = (async (_url: unknown, init?: { signal?: AbortSignal }) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(newAbortError()));
      });
    }) as unknown as typeof fetch;
    const controller = new AbortController();
    const pending = fetchWithTimeout('https://x.test/slow', { signal: controller.signal }, 5000);
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await assertion;
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not fetch at all when the signal is already aborted', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    const controller = new AbortController();
    controller.abort();
    await expect(
      fetchWithTimeout('https://x.test/', { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('isAbortError', () => {
  it('matches AbortError-shaped rejections only', () => {
    expect(isAbortError(newAbortError())).toBe(true);
    expect(isAbortError({ name: 'AbortError' })).toBe(true);
    expect(isAbortError(new Error('Timed out after 1s'))).toBe(false);
    expect(isAbortError('AbortError')).toBe(false);
    expect(isAbortError(null)).toBe(false);
    expect(isAbortError(undefined)).toBe(false);
  });
});
