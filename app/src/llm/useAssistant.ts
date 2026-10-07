import { useEffect, useRef, useState } from 'react';
import { useResourceDownload } from 'react-native-executorch';
import type { ChatMessage } from 'react-native-executorch/llm';
import { acquireEngine, sendTurn, stopGeneration, switchConversation } from './sharedEngine';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { PERSONAS } from '../personas';
import { PersonaId } from '../types';
import { CHAT_MAX_NEW_TOKENS, CHAT_TEMPERATURE } from './generation';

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
  sendMessage: ((text: string, onToken: (token: string) => void) => Promise<void>) | undefined;
  stop: (() => void) | undefined;
  modelLabel: string;
  /** What the engine is doing before it can chat (absent for engines that don't report it). */
  phase?: 'downloading' | 'loading' | 'preparing' | 'ready';
  /**
   * Download control for engines that fetch weights (absent for local GGUF).
   * Pausing aborts the in-flight transfer; the fetcher keeps the partial file
   * and resumes from it when loading is re-enabled.
   */
  download?: {
    paused: boolean;
    pause: () => void;
    resume: () => void;
  };
}

export function useBuiltinAssistant(
  modelId: string,
  personaId: PersonaId,
  seedMessages: SeedMessage[] = []
): AssistantSessionValue {
  const catalogModel = getModelById(modelId) ?? getModelById(DEFAULT_MODEL_ID)!;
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

  const [paused, setPaused] = useState(false);
  const { resource, downloadProgress, downloadError } = useResourceDownload(catalogModel.config, {
    preventLoad: paused,
  });
  const modelKey = resource?.modelPath;

  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ key: string; error: Error } | null>(null);

  // `resource` is the download hook's resolved state — stable once set.
  useEffect(() => {
    if (!resource) return;
    const key = resource.modelPath;
    let cancelled = false;
    acquireEngine(resource)
      .then(() => {
        if (!cancelled) setLoadedKey(key);
        return switchConversation(key, conversation, historyRef.current!);
      })
      .then(() => {
        if (!cancelled) setReadyKey(key);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setLoadError({ key, error: e instanceof Error ? e : new Error(String(e)) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [resource, conversation]);

  const isReady = !!modelKey && readyKey === modelKey && !paused;
  const error =
    downloadError ?? (loadError && loadError.key === modelKey ? loadError.error : null) ?? null;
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
        ? async (text: string, onToken: (token: string) => void) => {
            const reply = await sendTurn(
              modelKey,
              conversation,
              () => historyRef.current!,
              text,
              onToken,
              { temperature: CHAT_TEMPERATURE, maxNewTokens: CHAT_MAX_NEW_TOKENS }
            );
            historyRef.current = [
              ...historyRef.current!,
              { role: 'user', content: text },
              { role: 'assistant', content: reply },
            ];
          }
        : undefined,
    stop: stopGeneration,
    modelLabel: catalogModel.label,
    download: {
      paused,
      pause: () => setPaused(true),
      resume: () => setPaused(false),
    },
  };
}
