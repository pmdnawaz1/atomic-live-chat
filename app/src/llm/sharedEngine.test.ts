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
  constructor(public modelPath: string) {
    mockCreated.push(this);
  }
  prefill = (prompt: string) => {
    this.prefilled.push(prompt);
    this.pos += Math.ceil(prompt.length / 4);
  };
  generate = (_p: string, _c: unknown, onToken: (t: string) => void) => {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('boom');
    }
    for (const t of this.reply.split(' ')) onToken(t);
    onToken('<eos>');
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
    expect(mockCreated[0]!.prefilled).toEqual(['system:S|user:old question|assistant:old answer|']);
    // Same conversation again: nothing re-prefilled.
    await eng.switchConversation('lfm', 'a', []);
    expect(mockCreated[0]!.prefilled).toHaveLength(1);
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
    expect(mockCreated[0]!.prefilled[0]).toBe('system:A|user:earlier|assistant:yes|');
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
    expect(reprimed.startsWith('system:S|')).toBe(true);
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
});
