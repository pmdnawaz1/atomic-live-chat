import { describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

import { generate, readToken, resolveLlamaContextParams, stopLlamaContext } from './llamaEngine';

describe('readToken', () => {
  it('reads plain string chunks', () => {
    expect(readToken('hi')).toBe('hi');
  });
  it('reads every known token-field variant', () => {
    expect(readToken({ token: 'a' })).toBe('a');
    expect(readToken({ text: 'b' })).toBe('b');
    expect(readToken({ content: 'c' })).toBe('c');
    expect(readToken({ delta: 'd' })).toBe('d');
  });
  it('prefers token over the legacy fields', () => {
    expect(readToken({ token: 'a', text: 'b' })).toBe('a');
  });
  it('returns empty for unknown shapes', () => {
    expect(readToken({})).toBe('');
    expect(readToken(null)).toBe('');
    expect(readToken({ token: 42 })).toBe('');
  });
});

describe('resolveLlamaContextParams', () => {
  it('uses the model-reported context length', () => {
    expect(resolveLlamaContextParams({ n_ctx_train: 4096 }, 'ios')).toEqual({
      n_ctx: 4096,
      n_gpu_layers: 99,
    });
  });
  it('clamps to the phone-safe window', () => {
    expect(resolveLlamaContextParams({ n_ctx_train: 131072 }, 'ios').n_ctx).toBe(8192);
    expect(resolveLlamaContextParams({ n_ctx_train: 128 }, 'ios').n_ctx).toBe(1024);
  });
  it('falls back conservatively when the model reports nothing usable', () => {
    expect(resolveLlamaContextParams(null, 'ios')).toEqual({ n_ctx: 2048, n_gpu_layers: 99 });
    expect(resolveLlamaContextParams({ n_ctx_train: -5 }, 'ios').n_ctx).toBe(2048);
  });
  it('requests no GPU layers off iOS', () => {
    expect(resolveLlamaContextParams({ n_ctx_train: 4096 }, 'android')).toEqual({
      n_ctx: 4096,
      n_gpu_layers: 0,
    });
  });
});

describe('generate', () => {
  const streamTokens =
    (tokens: string[]) => async (_params: unknown, emit: (c: unknown) => void) => {
      for (const t of tokens) emit({ token: t });
    };

  it('throws when the context has no known completion API', async () => {
    await expect(generate({}, 'sys', [], 'hi', () => undefined)).rejects.toThrow(
      'no completion API'
    );
  });

  it('sends the messages form and returns the full reply', async () => {
    const seen: unknown[] = [];
    const ctx = {
      completion: async (params: unknown, emit: (c: unknown) => void) => {
        seen.push(params);
        await streamTokens(['Hel', 'lo'])(params, emit);
      },
    };
    const emitted: string[] = [];
    const reply = await generate(ctx, 'sys', [], 'hi', (t) => emitted.push(t));
    expect(reply).toBe('Hello');
    expect(emitted.join('')).toBe('Hello');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ n_predict: 512 });
  });

  it('honors an nPredict override for bounded one-shot calls', async () => {
    const seen: unknown[] = [];
    const ctx = {
      completion: async (params: unknown, emit: (c: unknown) => void) => {
        seen.push(params);
        await streamTokens(['chat'])(params, emit);
      },
    };
    const reply = await generate(ctx, 'sys', [], 'hi', () => undefined, { nPredict: 8 });
    expect(reply).toBe('chat');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ n_predict: 8 });
  });

  it('falls back to the prompt form without duplicating a partial first attempt', async () => {
    let calls = 0;
    const ctx = {
      completion: async (params: { messages?: unknown }, emit: (c: unknown) => void) => {
        calls += 1;
        if (params.messages) {
          emit({ token: 'partial-' });
          throw new Error('messages form unsupported');
        }
        await streamTokens(['full ', 'reply'])(params, emit);
      },
    };
    const emitted: string[] = [];
    const reply = await generate(ctx, 'sys', [], 'hi', (t) => emitted.push(t));
    expect(calls).toBe(2);
    expect(reply).toBe('full reply');
    // The partial first attempt is discarded, never streamed: no duplication.
    expect(emitted.join('')).toBe('full reply');
  });

  it('streams later turns live once the form is proven', async () => {
    const ctx = { completion: streamTokens(['a', 'b']) };
    const first: string[] = [];
    await generate(ctx, 'sys', [], 'one', (t) => first.push(t));
    expect(first).toEqual(['ab']); // probed turn: buffered, single flush
    const second: string[] = [];
    await generate(ctx, 'sys', [], 'two', (t) => second.push(t));
    expect(second).toEqual(['a', 'b']); // proven form: streamed token by token
  });
});

describe('stopLlamaContext', () => {
  it('prefers stopCompletion', () => {
    const stopCompletion = jest.fn();
    stopLlamaContext({ stopCompletion, stop: jest.fn() });
    expect(stopCompletion).toHaveBeenCalledTimes(1);
  });
  it.each(['stop', 'cancel', 'abort'] as const)('falls back to %s', (name) => {
    const fn = jest.fn();
    stopLlamaContext({ [name]: fn });
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('no-ops when no stop spelling exists and tolerates throwing stops', () => {
    expect(() => stopLlamaContext({})).not.toThrow();
    expect(() => stopLlamaContext(null)).not.toThrow();
    expect(() =>
      stopLlamaContext({
        stopCompletion: () => {
          throw new Error('x');
        },
      })
    ).not.toThrow();
  });
});
