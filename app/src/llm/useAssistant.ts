import { useEffect, useRef, useState } from 'react';
import { useResourceDownload } from 'react-native-executorch';
import type { ChatMessage } from 'react-native-executorch/llm';
import {
  acquireEngine,
  getLastTurnMetrics,
  runEphemeralTurn,
  sendTurn,
  stopGeneration,
  switchConversation,
  type GenerationMetrics,
} from './sharedEngine';
import type { DraftPrefix } from './speculation';
import { CLASSIFY_MAX_NEW_TOKENS, CLASSIFY_SYSTEM_PROMPT, parseClassifyIntent } from './classify';
import type { IntentKind } from '../memory/rewrite';
import { getModelById } from '../models/catalog';
import { cancelModelDownload, useDownloadStore } from '../models/downloadStore';
import { markModelLoaded, markModelUnloaded } from './loadedModels';
import { PERSONAS } from '../personas';
import { PersonaId } from '../types';
import { CHAT_MAX_NEW_TOKENS, CHAT_TEMPERATURE } from './generation';
import { probe, probeFail } from '../logging/probes';

export interface SeedMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Wraps react-native-executorch's chat session with our persona system
 * prompt and catalog model selection. All inference runs on-device — this
 * hook never makes a network call itself (the underlying model file is
 * fetched once and cached locally the first time it's used).
 *
 * `seedMessages` prefills the session's history/KV-cache (e.g. resuming a
 * saved thread, or replaying history up to an edit/regenerate point). The
 * caller is expected to remount this hook (via a changing `key` on the
 * component that calls it) whenever `seedMessages` should take effect —
 * react-native-executorch's session only re-initializes when its resolved
 * model *resource* changes, not when `options.initialMessages` changes, so
 * changing the seed alone won't rebuild an already-running session.
 */
/**
 * The minimal session contract every engine (ExecuTorch builtin, llama.rn
 * fallback) must satisfy. AssistantSession is written against this, never
 * against one engine's concrete hook.
 */
export interface AssistantSessionValue {
  isReady: boolean;
  error: Error | null;
  downloadProgress: number;
  sendMessage:
    | ((
        text: string,
        onToken: (token: string) => void,
        draft?: DraftPrefix
      ) => Promise<GenerationMetrics>)
    | undefined;
  stop: (() => void) | undefined;
  modelLabel: string;
  /**
   * One-shot intent label for the rules-unsure path (`classifyWithFallback`).
   * History-free: never touches the live conversation. Absent until ready;
   * throws on parse failure so the caller keeps the rules' answer.
   */
  classify?: (text: string) => Promise<IntentKind>;
  /** What the engine is doing before it can chat (absent for engines that don't report it). */
  phase?: 'downloading' | 'loading' | 'preparing' | 'ready';
  /**
   * Download control for engines that fetch weights (absent for local GGUF).
   * Pausing aborts the in-flight transfer; the fetcher keeps the partial file
   * and resumes from it when loading is re-enabled. Cancelling pauses and
   * reaps the partial files, so the next attempt starts clean.
   */
  download?: {
    paused: boolean;
    pause: () => void;
    resume: () => void;
    cancel: () => Promise<number>;
  };
}

/**
 * The app-wide download contract is 0..1, but `useResourceDownload` reports
 * the library's 0..100 percentage — normalize at the boundary so the banner,
 * the phase thresholds and the Models screen all agree.
 */
export function normalizeDownloadProgress(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.min(1, Math.max(0, percent / 100));
}

/** Surfaced instead of silently running another model's weights. */
export function unknownModelError(modelId: string): Error {
  return new Error(
    `Unknown model "${modelId}". Pick one from the Models tab — refusing to run other weights under this name.`
  );
}

/**
 * Acquire-then-switch orchestration for one resolved resource. Never touches
 * the engine after `isCancelled` flips (unmount / resource switch): a
 * post-cancel reseed would clobber the shared KV cache out from under the
 * session that replaced this one.
 */
export async function loadConversation(opts: {
  acquire: () => Promise<void>;
  switchTo: () => Promise<void>;
  isCancelled: () => boolean;
  onLoaded: () => void;
  onReady: () => void;
  onError: (error: Error) => void;
}): Promise<void> {
  try {
    await opts.acquire();
    if (opts.isCancelled()) return;
    opts.onLoaded();
    await opts.switchTo();
    if (opts.isCancelled()) return;
    opts.onReady();
  } catch (e) {
    if (opts.isCancelled()) return;
    opts.onError(e instanceof Error ? e : new Error(String(e)));
  }
}

export function useBuiltinAssistant(
  modelId: string,
  personaId: PersonaId,
  seedMessages: SeedMessage[] = []
): AssistantSessionValue {
  // No fallback: an unknown id must error visibly, never run the default
  // model's weights under the wrong label.
  const catalogModel = getModelById(modelId);
  const persona = PERSONAS[personaId];

  // This mount's conversation: system prompt + seed, plus every turn sent
  // from here. Kept so the shared engine can re-prime it if another
  // conversation took the KV cache in between.
  const historyRef = useRef<ChatMessage[] | null>(null);
  if (historyRef.current === null) {
    historyRef.current = [{ role: 'system', content: persona.systemPrompt }, ...seedMessages];
  }
  const [conversation] = useState(
    () => `conv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  );

  // Pause/progress live in the shared download store so the Models screen
  // shows and controls the same transfer the chat banner does.
  const paused = useDownloadStore((s) => s.paused[modelId] ?? false);
  const setPaused = useDownloadStore((s) => s.setPaused);
  const setProgress = useDownloadStore((s) => s.setProgress);
  const clearDownload = useDownloadStore((s) => s.clear);
  const {
    resource,
    downloadProgress: rawProgress,
    downloadError,
  } = useResourceDownload(catalogModel?.config, { preventLoad: paused || !catalogModel });
  const downloadProgress = normalizeDownloadProgress(rawProgress);
  const modelKey = resource?.modelPath;

  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ key: string; error: Error } | null>(null);

  // `resource` is the download hook's resolved state — stable once set.
  useEffect(() => {
    if (!resource) return;
    const key = resource.modelPath;
    let cancelled = false;
    void loadConversation({
      acquire: () => acquireEngine(resource),
      switchTo: () => switchConversation(key, conversation, historyRef.current!),
      isCancelled: () => cancelled,
      onLoaded: () => setLoadedKey(key),
      onReady: () => {
        probe('llm.engine-ready', true, key);
        setReadyKey(key);
      },
      onError: (error) => {
        probeFail('llm.engine-error', error);
        setLoadError({ key, error });
      },
    });
    return () => {
      cancelled = true;
    };
  }, [resource, conversation]);

  useEffect(() => {
    if (catalogModel) setProgress(modelId, downloadProgress);
  }, [catalogModel, modelId, downloadProgress, setProgress]);

  useEffect(() => () => clearDownload(modelId), [modelId, clearDownload]);

  // Weights are held from acquire on: register so the Models screen refuses
  // to delete them from under this live session.
  useEffect(() => {
    if (!catalogModel || !modelKey || loadedKey !== modelKey) return;
    markModelLoaded(modelId);
    return () => markModelUnloaded(modelId);
  }, [catalogModel, modelId, modelKey, loadedKey]);

  const isReady = !!catalogModel && !!modelKey && readyKey === modelKey && !paused;
  const unknownError = catalogModel ? null : unknownModelError(modelId);
  const error =
    unknownError ??
    downloadError ??
    (loadError && loadError.key === modelKey ? loadError.error : null) ??
    null;
  const phase: AssistantSessionValue['phase'] = isReady
    ? 'ready'
    : downloadProgress < 1 || !modelKey
      ? 'downloading'
      : loadedKey === modelKey
        ? 'preparing'
        : 'loading';

  return {
    isReady,
    error,
    downloadProgress,
    phase,
    sendMessage:
      isReady && modelKey
        ? async (text: string, onToken: (token: string) => void, draft?: DraftPrefix) => {
            const reply = await sendTurn(
              modelKey,
              conversation,
              () => historyRef.current!,
              text,
              onToken,
              { temperature: CHAT_TEMPERATURE, maxNewTokens: CHAT_MAX_NEW_TOKENS },
              draft
            );
            historyRef.current = [
              ...historyRef.current!,
              { role: 'user', content: text },
              { role: 'assistant', content: reply },
            ];
            return getLastTurnMetrics(modelKey);
          }
        : undefined,
    stop: stopGeneration,
    modelLabel: catalogModel?.label ?? modelId,
    classify:
      isReady && modelKey
        ? async (text: string) => {
            const reply = await runEphemeralTurn(modelKey, CLASSIFY_SYSTEM_PROMPT, text, {
              temperature: 0,
              maxNewTokens: CLASSIFY_MAX_NEW_TOKENS,
            });
            return parseClassifyIntent(reply);
          }
        : undefined,
    download: {
      paused,
      pause: () => setPaused(modelId, true),
      resume: () => setPaused(modelId, false),
      cancel: () => cancelModelDownload(modelId, catalogModel?.config),
    },
  };
}
