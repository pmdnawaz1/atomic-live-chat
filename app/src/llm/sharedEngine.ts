/**
 * One loaded model, many conversations.
 *
 * react-native-executorch's `createLLMChatSession` bakes one conversation into
 * one runner, so every new chat, thread switch or edit/regenerate disposed the
 * runner and loaded the whole model again (~40 s for LFM2.5-1.2B on a
 * mid-range phone). This module keeps the runner for the active model alive
 * across conversations and switches between them by resetting the KV cache
 * and prefilling the next conversation's history — a few seconds at most.
 *
 * The turn logic mirrors the library's chat session (lib/module/extensions/
 * llm/tasks/llmChatSession.js) minus tool calling, using the same exported
 * building blocks: runner, chat-template preprocessor, tokenizer config.
 * Every native call is serialized through one queue, and generation runs on a
 * worklet runtime so the UI thread never blocks.
 */
import RNBlobUtil from 'react-native-blob-util';
import { createWorkletRuntime, runOnRuntimeAsync, scheduleOnRN } from 'react-native-worklets';
import type { LLMModel } from 'react-native-executorch';
import {
  createChatPreprocessor,
  createLLMRunner,
  parseTokenizerConfig,
  type ChatMessage,
  type ChatPreprocessor,
  type LLMGenerationConfig,
  type LLMRunner,
  type Prompt,
} from 'react-native-executorch/llm';

const runtime = createWorkletRuntime({ name: 'SmartAIEngine' });

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Runs `fn` (a worklet or JSI host function) on the engine's worker runtime. */
function onWorker<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => Promise<R> {
  return async (...args: A) => {
    const result = await runOnRuntimeAsync(
      runtime,
      (argsArray: A): Result<R> => {
        'worklet';
        try {
          return { ok: true, value: fn(...argsArray) };
        } catch (e) {
          return { ok: false, error: (e as { message?: string })?.message ?? String(e) };
        }
      },
      args
    );
    if (!result.ok) throw new Error(result.error);
    return result.value;
  };
}

function generateWorklet(
  runner: LLMRunner,
  prompt: Prompt,
  genConfig: LLMGenerationConfig | undefined,
  eosToken: string,
  onToken: (token: string) => void
): string {
  'worklet';
  let response = '';
  runner.generate(prompt, genConfig, (token: string) => {
    if (token === eosToken) return;
    response += token;
    scheduleOnRN(onToken, token);
  });
  return response;
}

interface Engine {
  key: string;
  runner: LLMRunner;
  preprocessor: ChatPreprocessor;
  eosToken: string;
  prefill: (prompt: Prompt) => Promise<void>;
  generate: (
    runner: LLMRunner,
    prompt: Prompt,
    genConfig: LLMGenerationConfig | undefined,
    eosToken: string,
    onToken: (token: string) => void
  ) => Promise<string>;
  /** Conversation currently held in the KV cache. */
  conversation: string | null;
  history: ChatMessage[];
}

let engine: Engine | null = null;
let loading: { key: string; promise: Promise<Engine> } | null = null;
/** Serializes every native call: loads, reseeds, turns. */
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(op: () => Promise<T>): Promise<T> {
  const next = queue.then(op, op);
  queue = next.catch(() => undefined);
  return next;
}

function disposeEngine(): void {
  if (!engine) return;
  try {
    engine.runner.stop();
  } catch {
    // not generating
  }
  engine.preprocessor.dispose();
  engine.runner.dispose();
  engine = null;
}

async function loadEngine(resource: LLMModel): Promise<Engine> {
  const key = resource.modelPath;
  const tokenizerConfig = parseTokenizerConfig(
    JSON.parse(await RNBlobUtil.fs.readFile(resource.tokenizerConfigPath, 'utf8'))
  );
  const preprocessor = createChatPreprocessor({
    chatTemplate: tokenizerConfig.chatTemplate,
    modalities: resource.modalities,
    preprocessorConfig: resource.preprocessorConfig,
  });
  try {
    const runner = await onWorker(createLLMRunner)(
      resource.modelPath,
      resource.tokenizerPath,
      resource.modalities
    );
    return {
      key,
      runner,
      preprocessor,
      eosToken: tokenizerConfig.eosToken,
      prefill: onWorker(runner.prefill),
      generate: onWorker(generateWorklet),
      conversation: null,
      history: [],
    };
  } catch (e) {
    preprocessor.dispose();
    throw e;
  }
}

/**
 * Loads the model (or reuses it when already loaded). Switching to another
 * model disposes the previous runner first — two 1–4B models don't fit in
 * phone RAM side by side.
 */
export function acquireEngine(resource: LLMModel): Promise<void> {
  const key = resource.modelPath;
  if (engine?.key === key) return Promise.resolve();
  if (loading?.key === key) return loading.promise.then(() => undefined);
  const promise = enqueue(async () => {
    disposeEngine();
    engine = await loadEngine(resource);
    return engine;
  });
  loading = { key, promise };
  return promise.then(
    () => {
      if (loading?.promise === promise) loading = null;
    },
    (e) => {
      if (loading?.promise === promise) loading = null;
      throw e;
    }
  );
}

function current(key: string): Engine {
  if (!engine || engine.key !== key) throw new Error('Model is not loaded');
  return engine;
}

async function prefillHistory(e: Engine, count: number): Promise<void> {
  if (count <= 0) return;
  const prompt = e.preprocessor.process(e.history, count, { addGenPrompt: false });
  await e.prefill(prompt);
  e.preprocessor.clear();
}

/** Tokens kept free for the reply itself. */
const REPLY_RESERVE_TOKENS = 700;
/** Rough chars-per-token for budgeting (English prose / markdown). */
const CHARS_PER_TOKEN = 3.5;

function contentLength(m: ChatMessage): number {
  return typeof m.content === 'string' ? m.content.length : 0;
}

/**
 * If the next turn won't fit in the context window, drops the oldest
 * exchanges from the model's memory (never the system prompt, never the chat
 * the user sees) and re-prefills. Without this a long chat silently hit the
 * KV-cache limit and replies came back empty or cut off.
 */
async function makeRoom(e: Engine, text: string): Promise<void> {
  const { pos, maxSeqLen } = e.runner.getKVCacheState();
  const needed = Math.ceil(text.length / CHARS_PER_TOKEN) + REPLY_RESERVE_TOKENS;
  if (pos + needed <= maxSeqLen) return;

  const system = e.history.filter((m) => m.role === 'system');
  const rest = e.history.filter((m) => m.role !== 'system');
  const budgetChars = (maxSeqLen - needed) * CHARS_PER_TOKEN;
  let used = system.reduce((n, m) => n + contentLength(m), 0);
  const kept: ChatMessage[] = [];
  for (let i = rest.length - 1; i >= 0; i--) {
    const len = contentLength(rest[i]!) + 16;
    if (used + len > budgetChars) break;
    kept.unshift(rest[i]!);
    used += len;
  }
  // Start on a user turn so the template stays well-formed.
  while (kept.length > 0 && kept[0]!.role !== 'user') kept.shift();

  e.runner.reset();
  e.history = [...system, ...kept];
  await prefillHistory(e, e.history.length);
}

/** Makes `conversation` the one held in the KV cache, prefilling `messages` if it isn't. */
export function switchConversation(
  modelKey: string,
  conversation: string,
  messages: readonly ChatMessage[]
): Promise<void> {
  return enqueue(async () => {
    const e = current(modelKey);
    if (e.conversation === conversation) return;
    e.runner.reset();
    e.history = [...messages];
    e.conversation = conversation;
    try {
      await prefillHistory(e, e.history.length);
    } catch (err) {
      e.conversation = null;
      e.runner.reset();
      throw err;
    }
  });
}

/**
 * Runs one user turn in `conversation`, streaming tokens to `onToken`.
 * If another conversation took the KV cache meanwhile, the caller's
 * `reseed()` messages are prefilled again first.
 */
export function sendTurn(
  modelKey: string,
  conversation: string,
  reseed: () => readonly ChatMessage[],
  text: string,
  onToken: (token: string) => void,
  genConfig?: LLMGenerationConfig
): Promise<string> {
  return enqueue(async () => {
    const e = current(modelKey);
    if (e.conversation !== conversation) {
      e.runner.reset();
      e.history = [...reseed()];
      e.conversation = conversation;
      await prefillHistory(e, e.history.length);
    }

    await makeRoom(e, text);
    const startPos = e.runner.getKVCacheState().pos;
    const startLen = e.history.length;
    e.history.push({ role: 'user', content: text });
    try {
      await prefillHistory(e, 1);
      const posAtEndOfUser = e.runner.getKVCacheState().pos;
      const genPrompt = e.preprocessor.process(e.history, 0, { addGenPrompt: true });
      const response = await e.generate(e.runner, genPrompt, genConfig, e.eosToken, onToken);
      e.preprocessor.clear();
      // Rewind to the end of the user turn and commit the reply with its
      // proper closing delimiters, exactly like the library's session does.
      e.runner.reset(posAtEndOfUser);
      e.history.push({ role: 'assistant', content: response });
      await prefillHistory(e, 1);
      return response;
    } catch (err) {
      e.history.length = startLen;
      e.preprocessor.clear();
      e.runner.reset(startPos);
      throw err;
    }
  });
}

/** Interrupts the running generation (safe to call any time). */
export function stopGeneration(): void {
  try {
    engine?.runner.stop();
  } catch {
    // nothing running
  }
}

/** KV-cache usage of the loaded model, or null when nothing is loaded. */
export function kvUsage(): { pos: number; maxSeqLen: number } | null {
  if (!engine) return null;
  const s = engine.runner.getKVCacheState();
  return { pos: s.pos, maxSeqLen: s.maxSeqLen };
}
