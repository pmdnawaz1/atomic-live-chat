import { useLLMChatSession } from 'react-native-executorch';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { PERSONAS } from '../personas';
import { PersonaId } from '../types';

/**
 * Wraps react-native-executorch's chat session with our persona system
 * prompt and catalog model selection. All inference runs on-device — this
 * hook never makes a network call itself (the underlying model file is
 * fetched once and cached locally the first time it's used).
 */
export function useAssistant(modelId: string, personaId: PersonaId) {
  const catalogModel = getModelById(modelId) ?? getModelById(DEFAULT_MODEL_ID)!;
  const persona = PERSONAS[personaId];

  const session = useLLMChatSession(catalogModel.config, {
    initialMessages: [{ role: 'system', content: persona.systemPrompt }],
  });

  return {
    ...session,
    catalogModel,
    persona,
  };
}
