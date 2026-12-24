import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { SeedMessage } from './useAssistant';
import type { GenerationMetrics } from './sharedEngine';
import { CLASSIFY_MAX_NEW_TOKENS, CLASSIFY_SYSTEM_PROMPT, parseClassifyIntent } from './classify';
import type { IntentKind } from '../memory/rewrite';
import { probe, probeFail } from '../logging/probes';

/**
 * Fallback inference engine for GGUF models outside the ExecuTorch catalog
 * (docs/project-plan.md architecture: `llama.rn`, llama.cpp bindings).
 *
 * Everything here is defensive by design: the `llama.rn` API has drifted
 * across versions (constructor vs `initLlama`, callback shapes), and this
 * environment cannot compile or run native modules. All access goes through
 * runtime capability probes with `any`-level casts so a version mismatch can
 * never break typecheck or crash the ExecuTorch path — worst case the
 * fallback reports itself unavailable and the UI hides it. First real-device
 * run must exercise: register a GGUF, load it, send, regenerate, stop.
 */

const CUSTOM_MODEL_PREFIX = 'custom:';

export function isCustomModelId(modelId: string): boolean {
  return modelId.startsWith(CUSTOM_MODEL_PREFIX);
}

let llamaModule: Record<string, any> | null | undefined;

/**
 * Loads llama.rn lazily. A literal `require('llama.rn')` is what makes Metro
 * bundle it — the old `globalThis.require(name)` lookup always returned null
 * because Metro defines no global `require`. Inside try/catch so a build
 * without the native module degrades to "unavailable" instead of crashing.
 */
function getLlamaModule(): Record<string, any> | null {
  if (llamaModule !== undefined) return llamaModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('llama.rn') as unknown;
    llamaModule = mod && typeof mod === 'object' ? (mod as Record<string, any>) : null;
  } catch {
    llamaModule = null;
  }
  return llamaModule;
}

export function isLlamaRnAvailable(): boolean {
  const mod = getLlamaModule();
  if (!mod) return false;
  return (
    typeof mod.initLlama === 'function' ||
    typeof mod.LlamaContext === 'function' ||
    typeof mod.default?.initLlama === 'function'
  );
}

/** Conservative fallback context when the model won't report its own. */
const DEFAULT_N_CTX = 2048;
/** Ceiling: phone KV-cache memory is the real constraint, not the GGUF header. */
const MAX_N_CTX = 8192;
/** Floor: below this the system prompt plus one turn doesn't fit. */
const MIN_N_CTX = 1024;

/**
 * Derives context params from the model file and the device instead of
 * hardcoding them. n_ctx comes from the GGUF metadata's trained context
 * length (clamped to a phone-safe window); n_gpu_layers follows the
 * platform — llama.rn documents GPU layers as iOS-only, so Android asks
 * for none rather than 99 layers no backend can honor.
 */
export function resolveLlamaContextParams(
  modelInfo: unknown,
  platformOs: string = Platform.OS
): { n_ctx: number; n_gpu_layers: number } {
  let trained: number | undefined;
  if (modelInfo && typeof modelInfo === 'object') {
    const info = modelInfo as Record<string, unknown>;
    for (const key of ['n_ctx_train', 'context_length', 'llama.context_length']) {
      const value = info[key];
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        trained = value;
        break;
      }
    }
  }
  const n_ctx = Math.min(MAX_N_CTX, Math.max(MIN_N_CTX, Math.floor(trained ?? DEFAULT_N_CTX)));
  return { n_ctx, n_gpu_layers: platformOs === 'ios' ? 99 : 0 };
}

async function readModelInfo(
  mod: Record<string, any>,
  modelUri: string
): Promise<Record<string, unknown> | null> {
  const loader = mod.loadLlamaModelInfo ?? mod.default?.loadLlamaModelInfo;
  if (typeof loader !== 'function') return null;
  try {
    const info = await loader(modelUri);
    return info && typeof info === 'object' ? (info as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function initContext(modelUri: string): Promise<any> {
  const mod = getLlamaModule();
  if (!mod) throw new Error('llama.rn is not installed in this build.');
  const init =
    mod.initLlama ??
    mod.default?.initLlama ??
    (mod.LlamaContext ? (o: any) => new mod.LlamaContext(o) : null);
  if (typeof init !== 'function') {
    throw new Error('This llama.rn version exposes no known initializer.');
  }
  const modelInfo = await readModelInfo(mod, modelUri);
  return await init({ model: modelUri, ...resolveLlamaContextParams(modelInfo) });
}

/**
 * Token text from a completion callback chunk. Current llama.rn emits
 * `{ token }`, but the shape has drifted across versions, so the known
 * historical field names are probed before giving up.
 */
export function readToken(chunk: unknown): string {
  if (typeof chunk === 'string') return chunk;
  if (chunk && typeof chunk === 'object') {
    const record = chunk as Record<string, unknown>;
    for (const key of ['token', 'text', 'content', 'delta']) {
      const value = record[key];
      if (typeof value === 'string' && value) return value;
    }
  }
  return '';
}

/** Which completion shape a context accepted — remembered so later turns skip the probe. */
type CompletionForm = 'messages' | 'prompt';
const completionFormCache = new WeakMap<object, CompletionForm>();

/**
 * Runs one turn against an initialized context. Tries the chat-messages form
 * first, falls back to a plain-prompt form, because different `llama.rn`
 * versions accept different shapes. Returns the full response text (also
 * streamed through `onToken`) so the caller can extend its history.
 *
 * The first attempt's tokens are buffered, not streamed: if it fails partway
 * and the fallback runs, streaming both would concatenate a partial reply
 * with the retry into a duplicated answer. Once a form has proven itself for
 * a context, later turns stream it live.
 */
export async function generate(
  ctx: any,
  systemPrompt: string,
  history: SeedMessage[],
  text: string,
  onToken: (token: string) => void,
  opts?: { nPredict?: number }
): Promise<string> {
  if (!ctx || typeof ctx.completion !== 'function') {
    throw new Error('This llama.rn version has no completion API this adapter knows.');
  }
  const nPredict = opts?.nPredict ?? 512;
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: text },
  ];
  const runForm = async (form: CompletionForm, emit: (chunk: unknown) => void): Promise<void> => {
    if (form === 'messages') {
      await ctx.completion({ messages, n_predict: nPredict }, emit);
      return;
    }
    const transcript = messages.map((m) => `${m.role}: ${m.content}`).join('\n\n');
    await ctx.completion({ prompt: `${transcript}\n\nassistant:`, n_predict: nPredict }, emit);
  };

  const known = completionFormCache.get(ctx);
  if (known) {
    let full = '';
    await runForm(known, (chunk: unknown) => {
      const token = readToken(chunk);
      if (token) {
        full += token;
        onToken(token);
      }
    });
    return full;
  }

  let buffered = '';
  const buffer = (chunk: unknown) => {
    buffered += readToken(chunk);
  };
  try {
    await runForm('messages', buffer);
  } catch {
    // The messages form isn't supported (or failed before producing anything
    // usable): discard the partial buffer and retry as a plain prompt.
    buffered = '';
    await runForm('prompt', buffer);
    completionFormCache.set(ctx, 'prompt');
    if (buffered) onToken(buffered);
    return buffered;
  }
  completionFormCache.set(ctx, 'messages');
  if (buffered) onToken(buffered);
  return buffered;
}

/**
 * Stops an in-flight completion. Current llama.rn exposes `stopCompletion`,
 * but the name has drifted across versions — every known spelling is probed
 * so stop degrades to a no-op only when none exists.
 */
export function stopLlamaContext(ctx: unknown): void {
  if (!ctx || typeof ctx !== 'object') return;
  const record = ctx as Record<string, unknown>;
  for (const key of ['stopCompletion', 'stop', 'cancel', 'abort']) {
    const fn = record[key];
    if (typeof fn === 'function') {
      try {
        (fn as () => unknown).call(record);
      } catch {
        // Ignore teardown errors.
      }
      return;
    }
  }
}

export interface LlamaSession {
  isReady: boolean;
  error: Error | null;
  /** Local files don't download — 1 when ready, 0 while loading. */
  downloadProgress: number;
  /** The GGUF fallback ignores the experimental draft hint. */
  sendMessage:
    | ((
        text: string,
        onToken: (token: string) => void,
        draft?: unknown
      ) => Promise<GenerationMetrics>)
    | undefined;
  stop: (() => void) | undefined;
  modelLabel: string;
  /** One-shot intent label (see AssistantSessionValue.classify). History-free. */
  classify?: (text: string) => Promise<IntentKind>;
}

/**
 * Same shape contract as the ExecuTorch hook (minus catalog plumbing):
 * seed once at mount, append-only after. The caller remounts on branch jumps
 * via `key`, exactly like the builtin path.
 */
export function useLlamaAssistant(
  modelUri: string,
  modelLabel: string,
  systemPrompt: string,
  seed: SeedMessage[]
): LlamaSession {
  // Keyed by model file, so switching files reads as "not ready" until the
  // new one loads, without resetting state synchronously in the effect.
  const [readyUri, setReadyUri] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ uri: string; error: Error } | null>(null);
  const isReady = readyUri === modelUri;
  const error = failure?.uri === modelUri ? failure.error : null;
  const ctxRef = useRef<any>(null);
  const historyRef = useRef<SeedMessage[]>(seed);
  const systemRef = useRef(systemPrompt);
  // One context holds one conversation: concurrent sends would interleave
  // tokens into historyRef and corrupt it, so the second send is rejected.
  const busyRef = useRef(false);
  useEffect(() => {
    systemRef.current = systemPrompt;
  }, [systemPrompt]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ctx = await initContext(modelUri);
        if (cancelled) {
          try {
            await ctx?.release?.();
          } catch {
            // Ignore teardown errors.
          }
          return;
        }
        ctxRef.current = ctx;
        historyRef.current = seed;
        probe('llm.gguf-ready');
        setReadyUri(modelUri);
      } catch (e) {
        if (!cancelled) {
          probeFail('llm.gguf-error', e);
          setFailure({ uri: modelUri, error: e as Error });
        }
      }
    })();
    return () => {
      cancelled = true;
      try {
        const maybePromise = ctxRef.current?.release?.();
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      } catch {
        // Ignore teardown errors.
      }
      ctxRef.current = null;
    };
    // seed is mount-time only (caller remounts via key), like the builtin path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelUri]);

  const sendMessage = useCallback(
    async (
      text: string,
      onToken: (token: string) => void,
      _draft?: unknown
    ): Promise<GenerationMetrics> => {
      const ctx = ctxRef.current;
      if (!ctx) throw new Error('Custom model is not ready yet.');
      if (busyRef.current) throw new Error('A reply is already generating.');
      busyRef.current = true;
      const start = Date.now();
      let firstTokenAt = 0;
      try {
        const response = await generate(
          ctx,
          systemRef.current,
          historyRef.current,
          text,
          (token) => {
            if (!firstTokenAt) firstTokenAt = Date.now();
            onToken(token);
          }
        );
        historyRef.current = [
          ...historyRef.current,
          { role: 'user', content: text },
          { role: 'assistant', content: response },
        ];
        const total = Date.now() - start;
        return {
          prefillMs: 0,
          timeToFirstTokenMs: firstTokenAt ? firstTokenAt - start : total,
          decodeMs: firstTokenAt ? total - (firstTokenAt - start) : 0,
          modelLoadMs: 0,
          speculation: {
            attempted: false,
            accepted: false,
            draftWords: 0,
            source: null,
            overheadMs: 0,
          },
        };
      } finally {
        busyRef.current = false;
      }
    },
    []
  );

  const stop = useCallback(() => {
    stopLlamaContext(ctxRef.current);
  }, []);

  const classify = useCallback(async (text: string): Promise<IntentKind> => {
    const ctx = ctxRef.current;
    if (!ctx) throw new Error('Custom model is not ready yet.');
    if (busyRef.current) throw new Error('A reply is already generating.');
    busyRef.current = true;
    try {
      // Empty history: the classifier prompt is self-contained, and nothing
      // here may leak into the chat transcript.
      const reply = await generate(ctx, CLASSIFY_SYSTEM_PROMPT, [], text, () => undefined, {
        nPredict: CLASSIFY_MAX_NEW_TOKENS,
      });
      return parseClassifyIntent(reply);
    } finally {
      busyRef.current = false;
    }
  }, []);

  return {
    isReady,
    error,
    downloadProgress: isReady ? 1 : 0,
    sendMessage: isReady ? sendMessage : undefined,
    stop,
    modelLabel,
    classify: isReady ? classify : undefined,
  };
}
