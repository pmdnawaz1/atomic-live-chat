import { useMemo } from 'react';
import { useLLMChatSession } from 'react-native-executorch';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { PERSONAS } from '../personas';
import { PersonaId } from '../types';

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
export function useAssistant(modelId: string, personaId: PersonaId, seedMessages: SeedMessage[] = []) {
  const catalogModel = getModelById(modelId) ?? getModelById(DEFAULT_MODEL_ID)!;
  const persona = PERSONAS[personaId];

  const initialMessages = useMemo(
    () => [{ role: 'system' as const, content: persona.systemPrompt }, ...seedMessages],
    // seedMessages is only ever set once at mount time by the caller (it's
    // baked into the component `key`), so it's intentionally excluded here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [persona.systemPrompt]
  );

  const session = useLLMChatSession(catalogModel.config, { initialMessages });

  return {
    ...session,
    catalogModel,
    persona,
  };
}
