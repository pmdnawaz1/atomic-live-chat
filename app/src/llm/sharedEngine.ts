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
  type LLMGenerationStats,
  type LLMRunner,
  type Prompt,
} from 'react-native-executorch/llm';
import { CHARS_PER_TOKEN, REPLY_RESERVE_TOKENS } from './generation';
import { draftTokenAgrees, type DraftPrefix } from './speculation';

const runtime = createWorkletRuntime({ name: 'SmartAIEngine' });

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Wall-clock breakdown of one turn, surfaced through the trace viewer. */
export interface GenerationMetrics {
  prefillMs: number;
  timeToFirstTokenMs: number;
  decodeMs: number;
  /** Non-zero only on the turn that actually loaded the model. */
  modelLoadMs: number;
  speculation: {
    attempted: boolean;
    accepted: boolean;
    draftWords: number;
    source: DraftPrefix['source'] | null;
    overheadMs: number;
  };
}

const emptyMetrics = (): GenerationMetrics => ({
  prefillMs: 0,
  timeToFirstTokenMs: 0,
  decodeMs: 0,
  modelLoadMs: 0,
  speculation: {
    attempted: false,
    accepted: false,
    draftWords: 0,
    source: null,
    overheadMs: 0,
  },
});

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

function prefillWorklet(runner: LLMRunner, prompt: Prompt): void {
  'worklet';
  // The runner crosses as an argument (like generateWorklet below), never as
  // a detached method reference — `runner.prefill` passed bare loses its
  // receiver on runners whose prefill is a prototype method.
  runner.prefill(prompt);
}

/**
 * Filters one streamed token against the eos marker. Exact-equality alone
 * leaked eos into replies whenever the marker arrived embedded in a longer
 * token or split across two callbacks, so this strips embedded occurrences
 * and holds back a trailing fragment that could be the head of a split
 * marker. Returns the text safe to emit now plus the new held fragment.
 */
export function filterEosToken(
  token: string,
  eosToken: string,
  held: string
): [emit: string, held: string] {
  if (!eosToken) return [held + token, ''];
  const text = held + token;
  const cleaned = text.split(eosToken).join('');
  // Longest trailing run that could still grow into the marker.
  let hold = '';
  const maxHold = Math.min(cleaned.length, eosToken.length - 1);
  for (let n = maxHold; n > 0; n--) {
    if (eosToken.startsWith(cleaned.slice(cleaned.length - n))) {
      hold = cleaned.slice(cleaned.length - n);
      break;
    }
  }
  return [cleaned.slice(0, cleaned.length - hold.length), hold];
}

interface GenerateResult {
  text: string;
  stats: LLMGenerationStats | undefined;
}

function generateWorklet(
  runner: LLMRunner,
  prompt: Prompt,
  genConfig: LLMGenerationConfig | undefined,
  eosToken: string,
  onToken: (token: string) => void
): GenerateResult {
  'worklet';
  let response = '';
  // NOTE: filterEosToken is inlined here rather than called — worklets can't
  // close over module-scope helpers. Keep the two in sync (see its unit test).
  const filterInline = (token: string, held: string): [string, string] => {
    if (!eosToken) return [held + token, ''];
    const text = held + token;
    const cleaned = text.split(eosToken).join('');
    let hold = '';
    const maxHold = Math.min(cleaned.length, eosToken.length - 1);
    for (let n = maxHold; n > 0; n--) {
      if (eosToken.startsWith(cleaned.slice(cleaned.length - n))) {
        hold = cleaned.slice(cleaned.length - n);
        break;
      }
    }
    return [cleaned.slice(0, cleaned.length - hold.length), hold];
  };
  let held = '';
  const stats = runner.generate(prompt, genConfig, (token: string) => {
    const [emit, nextHeld] = filterInline(token, held);
    held = nextHeld;
    if (!emit) return;
    response += emit;
    scheduleOnRN(onToken, emit);
  });
  // End of stream: nothing more can complete a partial marker, so any held
  // fragment that isn't a full marker is real text — emit it whole.
  const tail = eosToken ? held.split(eosToken).join('') : held;
  if (tail) {
    response += tail;
    scheduleOnRN(onToken, tail);
  }
  return { text: response, stats };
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
  ) => Promise<GenerateResult>;
  /** Conversation currently held in the KV cache. */
  conversation: string | null;
  history: ChatMessage[];
  /** One-time load cost, attributed to the first turn that uses this engine. */
  loadMs: number;
  /** Timings for the turn currently in flight (only set inside sendTurn). */
  timings: { prefillMs: number } | null;
  /** Metrics from the most recently completed turn. */
  lastMetrics: GenerationMetrics;
  /** Shared leading system messages prefilled once and forked by every thread. */
  prefixKey: string | null;
  prefixPos: number;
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
  const loadStart = Date.now();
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
    const runPrefill = onWorker(prefillWorklet);
    return {
      key,
      runner,
      preprocessor,
      eosToken: tokenizerConfig.eosToken,
      prefill: (prompt: Prompt) => runPrefill(runner, prompt),
      generate: onWorker(generateWorklet),
      conversation: null,
      history: [],
      loadMs: Date.now() - loadStart,
      timings: null,
      lastMetrics: emptyMetrics(),
      prefixKey: null,
      prefixPos: 0,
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

/** Metrics for the last completed turn on `key` (zeros before the first turn). */
export function getLastTurnMetrics(key: string): GenerationMetrics {
  if (!engine || engine.key !== key) return emptyMetrics();
  return { ...engine.lastMetrics, speculation: { ...engine.lastMetrics.speculation } };
}

async function prefillHistory(e: Engine, count: number): Promise<void> {
  if (count <= 0) return;
  const prompt = e.preprocessor.process(e.history, count, { addGenPrompt: false });
  const start = Date.now();
  await e.prefill(prompt);
  if (e.timings) e.timings.prefillMs += Date.now() - start;
  e.preprocessor.clear();
}

/** Prefills raw text (used by the experimental draft path) with timing. */
async function prefillText(e: Engine, text: string): Promise<void> {
  if (!text) return;
  const start = Date.now();
  await e.prefill(text);
  if (e.timings) e.timings.prefillMs += Date.now() - start;
}

/**
 * The chat template's assistant turn opener — the difference between rendering
 * with and without `addGenPrompt`. Prefilling this plus a draft lets the native
 * runner continue from the draft with an empty continuation prompt.
 */
function assistantHeader(e: Engine): string {
  const without = e.preprocessor.process(e.history, 0, { addGenPrompt: false });
  const withGen = e.preprocessor.process(e.history, 0, { addGenPrompt: true });
  const a = String(without);
  const b = String(withGen);
  return b.startsWith(a) ? b.slice(a.length) : '';
}

function sharedPrefix(messages: readonly ChatMessage[]): ChatMessage[] {
  const prefix: ChatMessage[] = [];
  for (const m of messages) {
    if (m.role !== 'system') break;
    prefix.push(m);
  }
  return prefix;
}

/**
 * Prefills the invariant leading system messages once. Every conversation is
 * then a fork from `prefixPos` via `runner.reset(pos)`, so switching threads
 * never re-pays for the persona/system prompt.
 */
async function ensurePrefix(e: Engine, messages: readonly ChatMessage[]): Promise<number> {
  const prefix = sharedPrefix(messages);
  const key = JSON.stringify(prefix);
  if (e.prefixKey === key) return prefix.length;
  e.prefixKey = null;
  e.runner.reset(0);
  if (prefix.length > 0) {
    const prompt = e.preprocessor.process(prefix, prefix.length, { addGenPrompt: false });
    await e.prefill(prompt);
    e.preprocessor.clear();
  }
  e.prefixKey = key;
  e.prefixPos = e.runner.getKVCacheState().pos;
  return prefix.length;
}

/** Resets to the shared prefix and prefills only this conversation's tail. */
async function primeHistory(e: Engine, messages: readonly ChatMessage[]): Promise<void> {
  const prefixCount = await ensurePrefix(e, messages);
  e.runner.reset(e.prefixPos);
  e.history = [...messages];
  const tail = e.history.length - prefixCount;
  if (tail > 0) await prefillHistory(e, tail);
}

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

  await primeHistory(e, [...system, ...kept]);
}

// The attachment comes first and the question comes last.
function shortenPrompt(text: string, limit: number): string {
  const marker = '\n[… truncated …]\n';
  const head = Math.floor((limit - marker.length) / 2);
  return text.slice(0, head) + marker + text.slice(head + marker.length - limit);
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
    try {
      await primeHistory(e, messages);
      e.conversation = conversation;
    } catch (err) {
      e.conversation = null;
      e.prefixKey = null;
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
  genConfig?: LLMGenerationConfig,
  draft?: DraftPrefix
): Promise<string> {
  return enqueue(async () => {
    const e = current(modelKey);
    if (e.conversation !== conversation) {
      try {
        await primeHistory(e, reseed());
        e.conversation = conversation;
      } catch (err) {
        // Same contract as switchConversation: a failed reseed must not leave
        // the conversation marked current with an empty cache, or later turns
        // skip the reseed and generate in the wrong context.
        e.conversation = null;
        e.prefixKey = null;
        e.runner.reset();
        throw err;
      }
    }

    await makeRoom(e, text);
    // Leave headroom for template tokens and denser-than-English OCR.
    const { pos, maxSeqLen } = e.runner.getKVCacheState();
    const cap = Math.floor((maxSeqLen - pos - REPLY_RESERVE_TOKENS - 64) * 2.5);
    if (cap >= 128 && text.length > cap) text = shortenPrompt(text, cap);
    const startPos = e.runner.getKVCacheState().pos;
    const startLen = e.history.length;
    e.history.push({ role: 'user', content: text });

    const metrics = emptyMetrics();
    metrics.modelLoadMs = e.loadMs;
    e.timings = { prefillMs: 0 };
    const turnStart = Date.now();
    let firstTokenAt = 0;
    const stream = (token: string) => {
      if (!firstTokenAt) firstTokenAt = Date.now();
      onToken(token);
    };

    try {
      try {
        await prefillHistory(e, 1);
      } catch (error) {
        // Retry only before streaming. Undo any partial native writes first.
        if (text.length < 512 || !/NotSupported|tensor resize/i.test(String(error))) throw error;
        e.runner.reset(startPos);
        e.preprocessor.clear();
        e.history[startLen] = {
          role: 'user',
          content: shortenPrompt(text, Math.floor(text.length / 2)),
        };
        await prefillHistory(e, 1);
      }
      const posAtEndOfUser = e.runner.getKVCacheState().pos;
      const genPrompt = e.preprocessor.process(e.history, 0, { addGenPrompt: true });

      let response = '';
      let accepted = false;
      let lastStats: LLMGenerationStats | undefined;

      // ---- Experimental single-token-verified speculation ----
      // A draft comes from an n-gram in the conversation/web context. We
      // prefill all but its last word in one batched pass, ask the target for
      // the next token (greedy), and keep the draft only when it agrees.
      // This verifies the final draft token, not every token — deliberately
      // conservative and off by default outside dev builds.
      if (draft?.text.trim() && draft.source) {
        const words = draft.text.trim().split(/\s+/).filter(Boolean);
        const last = words.pop();
        if (last && words.length > 0) {
          const overheadStart = Date.now();
          metrics.speculation.attempted = true;
          metrics.speculation.draftWords = words.length + 1;
          metrics.speculation.source = draft.source;
          const header = assistantHeader(e);
          await prefillText(e, `${header}${words.join(' ')}`);
          const verdict = await e.generate(
            e.runner,
            '',
            { temperature: 0, maxNewTokens: 1 },
            e.eosToken,
            () => undefined
          );
          accepted = draftTokenAgrees(verdict.text, last);
          if (accepted) {
            await prefillText(e, last);
            const prefix = `${draft.text.trim()} `;
            stream(prefix);
            const continuation = await e.generate(e.runner, '', genConfig, e.eosToken, stream);
            response = prefix + continuation.text;
            lastStats = continuation.stats;
          } else {
            e.runner.reset(posAtEndOfUser);
          }
          metrics.speculation.overheadMs = Date.now() - overheadStart;
        }
      }

      if (!accepted) {
        const result = await e.generate(e.runner, genPrompt, genConfig, e.eosToken, stream);
        response = result.text;
        lastStats = result.stats;
      }

      e.preprocessor.clear();
      const total = Date.now() - turnStart;
      metrics.prefillMs = Math.max(e.timings?.prefillMs ?? 0, lastStats?.prefillDurationMs ?? 0);
      metrics.timeToFirstTokenMs = firstTokenAt ? firstTokenAt - turnStart : total;
      metrics.decodeMs = Math.max(0, total - metrics.timeToFirstTokenMs);
      metrics.speculation.accepted = accepted;
      e.lastMetrics = metrics;
      e.timings = null;

      // Rewind to the end of the user turn and commit the reply with its
      // proper closing delimiters, exactly like the library's session does.
      e.runner.reset(posAtEndOfUser);
      e.history.push({ role: 'assistant', content: response });
      await prefillHistory(e, 1);
      return response;
    } catch (err) {
      e.timings = null;
      e.lastMetrics = metrics;
      e.history.length = startLen;
      e.preprocessor.clear();
      e.runner.reset(startPos);
      throw err;
    }
  });
}

/** Branch from live history for classification, then rewind the cache. */
export function runEphemeralTurn(
  modelKey: string,
  systemPrompt: string,
  text: string,
  genConfig?: LLMGenerationConfig
): Promise<string> {
  return enqueue(async () => {
    const e = current(modelKey);
    const savedPos = e.runner.getKVCacheState().pos;
    const savedConversation = e.conversation;
    const savedHistory = [...e.history];
    const hasLiveConversation =
      savedConversation !== null && savedHistory.length > 0 && savedPos > 0;
    const turnStart = Date.now();
    e.timings = { prefillMs: 0 };
    try {
      let genPrompt: Prompt;
      if (hasLiveConversation) {
        // Branch off the live KV: the classifier instruction is carried inside
        // a synthetic user turn, so no system message is inserted mid-stream.
        // After generation we rewind to savedPos — the live prefix is intact.
        const synthetic: ChatMessage = {
          role: 'user',
          content: `${systemPrompt}\n\n${text}`,
        };
        const probeHistory = [...e.history, synthetic];
        const diff = e.preprocessor.process(probeHistory, 1, { addGenPrompt: false });
        await e.prefill(diff);
        if (e.timings) e.timings.prefillMs += Date.now() - turnStart;
        genPrompt = e.preprocessor.process(probeHistory, 0, { addGenPrompt: true });
      } else {
        // Cold start: no live KV to preserve, use a standalone exchange.
        e.prefixKey = null;
        e.runner.reset();
        const exchange: ChatMessage[] = [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: text },
        ];
        await primeHistory(e, exchange);
        e.conversation = '__ephemeral__';
        genPrompt = e.preprocessor.process(e.history, 0, { addGenPrompt: true });
      }
      const result = await e.generate(e.runner, genPrompt, genConfig, e.eosToken, () => undefined);
      const metrics = emptyMetrics();
      metrics.prefillMs = e.timings.prefillMs;
      metrics.timeToFirstTokenMs = Date.now() - turnStart;
      metrics.decodeMs = metrics.timeToFirstTokenMs;
      e.lastMetrics = metrics;
      return result.text;
    } finally {
      e.timings = null;
      if (!hasLiveConversation) e.prefixKey = null;
      e.runner.reset(savedPos);
      e.conversation = savedConversation;
      e.history = savedHistory;
      e.preprocessor.clear();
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
