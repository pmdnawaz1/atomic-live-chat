import { describe, expect, it } from '@jest/globals';
import { ApiError, apiPull, apiPushThreads } from './api';
import { ApiKeysForbiddenError } from './payload';

function stubFetch(status: number, body: unknown) {
  const calls: [string][] = [];
  const fn = async (input: string) => {
    calls.push([input]);
    return {
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
    };
  };
  return Object.assign(fn, { calls });
}

describe('sync api client', () => {
  it('pulls with the since cursor', async () => {
    const fetchFn = stubFetch(200, {
      settings: null,
      memoryNotes: [],
      threads: [],
      serverTime: 't',
    });
    const pull = await apiPull('http://host:3000/', 'tok', '2026-09-01T00:00:00.000Z', fetchFn);
    expect(fetchFn.calls).toHaveLength(1);
    expect(String(fetchFn.calls[0]?.[0])).toContain('since=2026-09-01');
    expect(pull.threads).toEqual([]);
  });

  it('pulls without a cursor for a full sync', async () => {
    const fetchFn = stubFetch(200, {
      settings: null,
      memoryNotes: [],
      threads: [],
      serverTime: 't',
    });
    await apiPull('http://host:3000', 'tok', null, fetchFn);
    expect(String(fetchFn.calls[0]?.[0])).not.toContain('since=');
  });

  it('parses the contract error envelope', async () => {
    const fetchFn = stubFetch(404, { error: { code: 'SHARE_NOT_FOUND', message: 'nope' } });
    await expect(apiPull('http://h', 'tok', null, fetchFn)).rejects.toMatchObject({
      status: 404,
      code: 'SHARE_NOT_FOUND',
    } satisfies Partial<ApiError>);
  });

  it('never sends a body containing apiKeys (rejected before fetch)', async () => {
    const fetchFn = stubFetch(200, { serverTime: 't' });
    await expect(
      apiPushThreads(
        'http://h',
        'tok',
        [{ id: 't', payload: { apiKeys: { brave: 'x' } }, updatedAt: 't', deletedAt: null }],
        fetchFn
      )
    ).rejects.toBeInstanceOf(ApiKeysForbiddenError);
    expect(fetchFn.calls).toHaveLength(0);
  });
});
