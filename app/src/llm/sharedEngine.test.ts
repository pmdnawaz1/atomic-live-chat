import { beforeEach, describe, expect, it, jest } from '@jest/globals';

/**
 * Engine logic against a fake runner: the native pieces (worklet runtime,
 * file reads, ExecuTorch runner, chat template) are replaced with a tiny
 * in-memory model whose "KV cache" is just the list of prefilled prompts.
 */

type Msg = { role: string; content?: unknown };

const mockCreated: MockRunner[] = [];

class MockRunner {
  pos = 0;
  prefilled: string[] = [];
  disposed = false;
  stopped = 0;
  maxSeqLen = 2048;
  reply = 'ok';
  failNext = false;
  failPrefillNext = false;
  constructor(public modelPath: string) {
    mockCreated.push(this);
  }
  // Prototype method (not an arrow property) on purpose: it uses `this`, so
  // detaching it from the runner throws — the regression test for the engine
  // calling prefill with its receiver.
  prefill(prompt: string) {
    if (this.failPrefillNext) {
      this.failPrefillNext = false;
      throw new Error('prefill boom');
    }
    this.prefilled.push(prompt);
    this.pos += Math.ceil(prompt.length / 4);
  }
  generate = (_p: string, _c: unknown, onToken: (t: string) => void) => {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('boom');
    }
    for (const t of this.reply.split(' ')) onToken(t);
    onToken('<eos>');
    return {
      numPromptTokens: 1,
      numGeneratedTokens: 1,
      firstTokenMs: 1,
      inferenceStartMs: 0,
      inferenceEndMs: 1,
      modelLoadStartMs: 0,
      modelLoadEndMs: 0,
    };
  };
  reset = (to?: number) => {
    this.pos = to ?? 0;
    if (to === undefined) this.prefilled = [];
  };
  stop = () => {
    this.stopped += 1;
  };
  dispose = () => {
    this.disposed = true;
  };
  getKVCacheState = () => ({
    pos: this.pos,
    maxSeqLen: this.maxSeqLen,
    remainingTokens: this.maxSeqLen - this.pos,
    usageRatio: this.pos / this.maxSeqLen,
  });
}

jest.mock('react-native-worklets', () => ({
  createWorkletRuntime: () => ({}),
  runOnRuntimeAsync: async (_rt: unknown, fn: (args: unknown[]) => unknown, args: unknown[]) =>
    fn(args),
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    fs: {
      readFile: async () => JSON.stringify({ chat_template: 'x', eos_token: '<eos>' }),
    },
  },
}));

jest.mock('react-native-executorch/llm', () => ({
  parseTokenizerConfig: (c: { chat_template: string; eos_token: string }) => ({
    chatTemplate: c.chat_template,
    eosToken: c.eos_token,
  }),
  createChatPreprocessor: () => ({
    dispose: () => undefined,
    clear: () => undefined,
    // Renders the last `k` messages as "role:content|" — enough to assert on.
    process: (history: Msg[], k: number, opts?: { addGenPrompt?: boolean }) =>
      history
        .slice(history.length - k)
        .map((m) => `${m.role}:${String(m.content)}|`)
        .join('') + (opts?.addGenPrompt ? 'assistant:' : ''),
  }),
  createLLMRunner: (modelPath: string) => new MockRunner(modelPath),
}));

type EngineModule = typeof import('./sharedEngine');
let eng: EngineModule;

const model = (path: string) => ({
  modelPath: path,
  tokenizerPath: `${path}.tok`,
  tokenizerConfigPath: `${path}.cfg`,
});

beforeEach(() => {
  jest.resetModules();
  mockCreated.length = 0;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module state per test
  eng = require('./sharedEngine') as EngineModule;
});

describe('sharedEngine', () => {
  it('loads a model once and reuses it across conversations', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'S' }]);
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'b', [{ role: 'system', content: 'S' }]);
    expect(mockCreated).toHaveLength(1);
  });

  it('prefills the new conversation history when switching', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [
      { role: 'system', content: 'S' },
      { role: 'user', content: 'old question' },
      { role: 'assistant', content: 'old answer' },
    ]);
    // System prompt is prefilled once as a forkable prefix; only the thread's
    // tail is re-primed on switch.
    expect(mockCreated[0]!.prefilled).toEqual([
      'system:S|',
      'user:old question|assistant:old answer|',
    ]);
    // Same conversation again: nothing re-prefilled.
    await eng.switchConversation('lfm', 'a', []);
    expect(mockCreated[0]!.prefilled).toHaveLength(2);
  });

  it('streams a turn and commits it to the conversation', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'S' }]);
    const tokens: string[] = [];
    const reply = await eng.sendTurn(
      'lfm',
      'a',
      () => [],
      'hi',
      (t) => tokens.push(t)
    );
    expect(reply).toBe('ok');
    expect(tokens).toEqual(['ok']); // eos filtered out
    expect(mockCreated[0]!.prefilled.slice(-2)).toEqual(['user:hi|', 'assistant:ok|']);
  });

  it('re-primes a conversation another chat displaced', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'A' }]);
    await eng.switchConversation('lfm', 'b', [{ role: 'system', content: 'B' }]);
    await eng.sendTurn(
      'lfm',
      'a',
      () => [
        { role: 'system', content: 'A' },
        { role: 'user', content: 'earlier' },
        { role: 'assistant', content: 'yes' },
      ],
      'next',
      () => undefined
    );
    expect(mockCreated[0]!.prefilled.slice(-4)).toEqual([
      'system:A|',
      'user:earlier|assistant:yes|',
      'user:next|',
      'assistant:ok|',
    ]);
  });

  it('runs an ephemeral turn without destroying the live KV prefix', async () => {
    await eng.acquireEngine(model('lfm'));
    const history: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
      { role: 'system', content: 'S' },
      { role: 'user', content: 'q' },
      { role: 'assistant', content: 'a' },
    ];
    await eng.switchConversation('lfm', 'a', history);
    const before = [...mockCreated[0]!.prefilled];
    const out = await eng.runEphemeralTurn('lfm', 'SYS', 'classify me');
    expect(out).toBe('ok');
    // The classifier branched off the live KV and rewound: the live prefix is
    // still there, so the next turn only prefills its own user message.
    expect(mockCreated[0]!.prefilled.slice(0, before.length)).toEqual(before);
    const posAfterClassify = mockCreated[0]!.pos;
    await eng.sendTurn(
      'lfm',
      'a',
      () => {
        throw new Error('reseed should not be needed');
      },
      'next',
      () => undefined
    );
    expect(mockCreated[0]!.prefilled).toHaveLength(before.length + 3);
    expect(posAfterClassify).toBeGreaterThan(0);
  });

  it('restores the live conversation even when ephemeral generation fails', async () => {
    await eng.acquireEngine(model('lfm'));
    const history: { role: 'system'; content: string }[] = [{ role: 'system', content: 'S' }];
    await eng.switchConversation('lfm', 'a', history);
    mockCreated[0]!.failNext = true;
    await expect(eng.runEphemeralTurn('lfm', 'SYS', 'boom')).rejects.toThrow('boom');
    // Live state survived the failed classifier: no reseed is needed.
    await eng.sendTurn(
      'lfm',
      'a',
      () => {
        throw new Error('reseed should not be needed');
      },
      'next',
      () => undefined
    );
    expect(mockCreated[0]!.prefilled.filter((p) => p === 'system:S|')).toHaveLength(1);
  });

  it('rolls history back when generation fails', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'S' }]);
    mockCreated[0]!.failNext = true;
    await expect(
      eng.sendTurn(
        'lfm',
        'a',
        () => [],
        'q1',
        () => undefined
      )
    ).rejects.toThrow('boom');
    mockCreated[0]!.prefilled = [];
    await eng.sendTurn(
      'lfm',
      'a',
      () => [],
      'q2',
      () => undefined
    );
    // q1 never made it into history: only q2's turn is prefilled next.
    expect(mockCreated[0]!.prefilled[0]).toBe('user:q2|');
  });

  it('trims the oldest turns when the context would overflow', async () => {
    await eng.acquireEngine(model('lfm'));
    const long = 'x'.repeat(2400);
    await eng.switchConversation('lfm', 'a', [
      { role: 'system', content: 'S' },
      { role: 'user', content: `first ${long}` },
      { role: 'assistant', content: long },
      { role: 'user', content: `second ${long}` },
      { role: 'assistant', content: 'short' },
    ]);
    const runner = mockCreated[0]!;
    runner.prefilled = [];
    await eng.sendTurn(
      'lfm',
      'a',
      () => [],
      'third',
      () => undefined
    );
    const reprimed = runner.prefilled[0]!;
    // System prefix is reusable and stays out of the re-prime.
    expect(reprimed.startsWith('user:')).toBe(true);
    expect(reprimed).not.toContain('first');
    expect(reprimed).toContain('second');
  });

  it('switching models disposes the previous runner', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.acquireEngine(model('gemma'));
    expect(mockCreated).toHaveLength(2);
    expect(mockCreated[0]!.disposed).toBe(true);
    await expect(eng.switchConversation('lfm', 'a', [])).rejects.toThrow('Model is not loaded');
  });

  it('retries the reseed after a failed mid-turn reseed instead of generating in empty context', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'A' }]);
    await eng.switchConversation('lfm', 'b', [{ role: 'system', content: 'B' }]);
    const reseed = () => [
      { role: 'system' as const, content: 'A' },
      { role: 'user' as const, content: 'earlier' },
    ];
    mockCreated[0]!.failPrefillNext = true;
    await expect(eng.sendTurn('lfm', 'a', reseed, 'next', () => undefined)).rejects.toThrow(
      'prefill boom'
    );
    mockCreated[0]!.prefilled = [];
    await eng.sendTurn('lfm', 'a', reseed, 'next', () => undefined);
    // The failed reseed must not have marked 'a' current: the retry re-prefills it.
    expect(mockCreated[0]!.prefilled.slice(0, 2)).toEqual(['system:A|', 'user:earlier|']);
  });

  it('rewinds a dense prefill and retries once with the question intact', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', []);
    const runner = mockCreated[0]!;
    const prefill = jest.spyOn(runner, 'prefill').mockImplementationOnce(() => {
      runner.pos = 2048;
      throw new Error('Error::NotSupported');
    });
    const stream = jest.fn();
    await eng.sendTurn('lfm', 'a', () => [], 'x'.repeat(3757) + 'why?', stream);
    expect(prefill.mock.calls[1]![0]).toMatch(/truncated.*why\?/s);
    expect(prefill.mock.calls[1]![0].length).toBeLessThan(1900);
    expect(runner.pos).toBeLessThan(2048);
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it('forks the shared system prefix instead of re-prefilling it per thread', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [
      { role: 'system', content: 'S' },
      { role: 'user', content: 'first' },
    ]);
    await eng.switchConversation('lfm', 'b', [
      { role: 'system', content: 'S' },
      { role: 'user', content: 'second' },
    ]);
    expect(mockCreated[0]!.prefilled.filter((p) => p === 'system:S|')).toHaveLength(1);
    expect(mockCreated[0]!.prefilled).toEqual(['system:S|', 'user:first|', 'user:second|']);
  });

  it('reports prefill and time-to-first-token metrics for a turn', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'S' }]);
    await eng.sendTurn(
      'lfm',
      'a',
      () => [],
      'hi',
      () => undefined
    );
    const m = eng.getLastTurnMetrics('lfm');
    expect(m.prefillMs).toBeGreaterThanOrEqual(0);
    expect(m.timeToFirstTokenMs).toBeGreaterThanOrEqual(0);
    expect(m.modelLoadMs).toBeGreaterThanOrEqual(0);
    expect(m.speculation.attempted).toBe(false);
  });

  it('keeps a verified draft prefix and streams it before the continuation', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'S' }]);
    mockCreated[0]!.reply = 'ok';
    const tokens: string[] = [];
    const reply = await eng.sendTurn(
      'lfm',
      'a',
      () => [],
      'q',
      (t) => tokens.push(t),
      undefined,
      { text: 'the answer ok', source: 'history', matchWords: 3 }
    );
    expect(reply).toContain('the answer ok');
    expect(tokens[0]).toContain('the answer ok');
    const m = eng.getLastTurnMetrics('lfm');
    expect(m.speculation.attempted).toBe(true);
    expect(m.speculation.accepted).toBe(true);
    expect(m.speculation.draftWords).toBe(3);
  });

  it('rejects a draft whose last token the target disagrees with', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'S' }]);
    mockCreated[0]!.reply = 'ok';
    const tokens: string[] = [];
    const reply = await eng.sendTurn(
      'lfm',
      'a',
      () => [],
      'q',
      (t) => tokens.push(t),
      undefined,
      { text: 'the answer nope', source: 'web', matchWords: 3 }
    );
    expect(reply).toBe('ok');
    expect(tokens.join('')).toBe('ok');
    const m = eng.getLastTurnMetrics('lfm');
    expect(m.speculation.attempted).toBe(true);
    expect(m.speculation.accepted).toBe(false);
  });

  it('strips eos embedded inside a token, not just exact-equality tokens', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'S' }]);
    mockCreated[0]!.reply = 'a<eos>b';
    const tokens: string[] = [];
    const reply = await eng.sendTurn(
      'lfm',
      'a',
      () => [],
      'hi',
      (t) => tokens.push(t)
    );
    expect(reply).toBe('ab');
    expect(tokens.join('')).toBe('ab');
  });

  it('strips eos split across two token callbacks', async () => {
    await eng.acquireEngine(model('lfm'));
    await eng.switchConversation('lfm', 'a', [{ role: 'system', content: 'S' }]);
    mockCreated[0]!.reply = 'x<eo s>y';
    const tokens: string[] = [];
    const reply = await eng.sendTurn(
      'lfm',
      'a',
      () => [],
      'hi',
      (t) => tokens.push(t)
    );
    // 'x<eo' + 's>y' completes the '<eos>' marker across the boundary: only x and y survive.
    expect(reply).toBe('xy');
    expect(tokens.join('')).toBe('xy');
  });
});

describe('filterEosToken', () => {
  const EOS = '<eos>';
  it('passes plain tokens through untouched', () => {
    expect(eng.filterEosToken('hello', EOS, '')).toEqual(['hello', '']);
  });
  it('drops an exact eos token', () => {
    expect(eng.filterEosToken('<eos>', EOS, '')).toEqual(['', '']);
  });
  it('strips embedded eos occurrences', () => {
    expect(eng.filterEosToken('a<eos>b', EOS, '')).toEqual(['ab', '']);
  });
  it('holds a trailing fragment that could start a split marker', () => {
    expect(eng.filterEosToken('x<eo', EOS, '')).toEqual(['x', '<eo']);
    // …and completes the filter when the rest arrives ('<eo'+'s>' is the marker; only 'y' survives).
    expect(eng.filterEosToken('s>y', EOS, '<eo')).toEqual(['y', '']);
  });
  it('keeps a held fragment that never becomes eos', () => {
    const [emit, held] = eng.filterEosToken('say <e', EOS, '');
    expect([emit, held]).toEqual(['say ', '<e']);
    expect(eng.filterEosToken('vening', EOS, held)).toEqual(['<evening', '']);
  });
});
