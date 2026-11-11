import { describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: { fs: { dirs: {}, isDir: jest.fn(), ls: jest.fn(), unlink: jest.fn() } },
}));
jest.mock('react-native-executorch', () => ({
  useResourceDownload: jest.fn(),
  models: { llm: { LFM2_5_1_2B: {}, GEMMA4_E2B: {}, PHI4_MINI: {} } },
}));
jest.mock('./sharedEngine', () => ({
  acquireEngine: jest.fn(),
  sendTurn: jest.fn(),
  stopGeneration: jest.fn(),
  switchConversation: jest.fn(),
}));

import { loadConversation, normalizeDownloadProgress, unknownModelError } from './useAssistant';

describe('normalizeDownloadProgress', () => {
  it('maps the library 0..100 percentage onto the app 0..1 contract', () => {
    expect(normalizeDownloadProgress(0)).toBe(0);
    expect(normalizeDownloadProgress(45)).toBe(0.45);
    expect(normalizeDownloadProgress(100)).toBe(1);
  });
  it('clamps garbage instead of leaking it into the banner', () => {
    expect(normalizeDownloadProgress(-5)).toBe(0);
    expect(normalizeDownloadProgress(450)).toBe(1);
    expect(normalizeDownloadProgress(Number.NaN)).toBe(0);
  });
});

describe('unknownModelError', () => {
  it('names the id and refuses the silent fallback', () => {
    const err = unknownModelError('custom:stale-id');
    expect(err.message).toContain('custom:stale-id');
    expect(err.message).toMatch(/refusing/i);
  });
});

describe('loadConversation', () => {
  const setup = () => {
    const calls: string[] = [];
    let cancelled = false;
    return {
      calls,
      cancel: () => {
        cancelled = true;
      },
      opts: {
        acquire: async () => {
          calls.push('acquire');
        },
        switchTo: async () => {
          calls.push('switch');
        },
        isCancelled: () => cancelled,
        onLoaded: () => {
          calls.push('loaded');
        },
        onReady: () => {
          calls.push('ready');
        },
        onError: (e: Error) => {
          calls.push(`error:${e.message}`);
        },
      },
    };
  };

  it('acquires, switches, then reports ready in order', async () => {
    const { calls, opts } = setup();
    await loadConversation(opts);
    expect(calls).toEqual(['acquire', 'loaded', 'switch', 'ready']);
  });

  it('never reseeds after cancel — no switch, no ready, no error', async () => {
    const { calls, opts, cancel } = setup();
    const running = loadConversation({
      ...opts,
      acquire: async () => {
        cancel();
      },
    });
    await running;
    expect(calls).toEqual([]);
  });

  it('skips ready when cancel lands between switch and ready', async () => {
    const { calls, opts, cancel } = setup();
    await loadConversation({
      ...opts,
      switchTo: async () => {
        calls.push('switch');
        cancel();
      },
    });
    expect(calls).toEqual(['acquire', 'loaded', 'switch']);
  });

  it('reports engine failures unless already cancelled', async () => {
    const { calls, opts } = setup();
    await loadConversation({
      ...opts,
      switchTo: async () => {
        throw new Error('prefill boom');
      },
    });
    expect(calls).toEqual(['acquire', 'loaded', 'error:prefill boom']);
  });

  it('swallows failures after cancel instead of faulting the new session', async () => {
    const { calls, opts, cancel } = setup();
    await loadConversation({
      ...opts,
      switchTo: async () => {
        cancel();
        throw new Error('prefill boom');
      },
    });
    expect(calls).toEqual(['acquire', 'loaded']);
  });
});
