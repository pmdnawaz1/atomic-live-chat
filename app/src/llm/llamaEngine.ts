import { useCallback, useEffect, useRef, useState } from 'react';
import { SeedMessage } from './useAssistant';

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
  return await init({ model: modelUri, n_ctx: 4096, n_gpu_layers: 99 });
}

function readToken(chunk: unknown): string {
  if (typeof chunk === 'string') return chunk;
  if (chunk && typeof chunk === 'object') {
    const token = (chunk as Record<string, unknown>).token;
    return typeof token === 'string' ? token : '';
  }
  return '';
}

/**
 * Runs one turn against an initialized context. Tries the chat-messages form
 * first, falls back to a plain-prompt form, because different `llama.rn`
 * versions accept different shapes. Returns the full response text (also
 * streamed through `onToken`) so the caller can extend its history.
 */
async function generate(
  ctx: any,
  systemPrompt: string,
  history: SeedMessage[],
  text: string,
  onToken: (token: string) => void
): Promise<string> {
  if (!ctx || typeof ctx.completion !== 'function') {
    throw new Error('This llama.rn version has no completion API this adapter knows.');
  }
  let full = '';
  const emit = (chunk: unknown) => {
    const token = readToken(chunk);
    if (token) {
      full += token;
      onToken(token);
    }
  };
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: text },
  ];
  try {
    await ctx.completion({ messages, n_predict: 512 }, emit);
    return full;
  } catch {
    const transcript = messages.map((m) => `${m.role}: ${m.content}`).join('\n\n');
    await ctx.completion({ prompt: `${transcript}\n\nassistant:`, n_predict: 512 }, emit);
    return full;
  }
}

export interface LlamaSession {
  isReady: boolean;
  error: Error | null;
  /** Local files don't download — 1 when ready, 0 while loading. */
  downloadProgress: number;
  sendMessage: ((text: string, onToken: (token: string) => void) => Promise<void>) | undefined;
  stop: (() => void) | undefined;
  modelLabel: string;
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
        setReadyUri(modelUri);
      } catch (e) {
        if (!cancelled) setFailure({ uri: modelUri, error: e as Error });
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

  const sendMessage = useCallback(async (text: string, onToken: (token: string) => void) => {
    const ctx = ctxRef.current;
    if (!ctx) throw new Error('Custom model is not ready yet.');
    const response = await generate(ctx, systemRef.current, historyRef.current, text, onToken);
    historyRef.current = [
      ...historyRef.current,
      { role: 'user', content: text },
      { role: 'assistant', content: response },
    ];
  }, []);

  const stop = useCallback(() => {
    try {
      ctxRef.current?.stopCompletion?.();
    } catch {
      // Ignore.
    }
  }, []);

  return {
    isReady,
    error,
    downloadProgress: isReady ? 1 : 0,
    sendMessage: isReady ? sendMessage : undefined,
    stop,
    modelLabel,
  };
}
