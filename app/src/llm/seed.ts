import { ChatThread, MessageNode } from '../types';
import { SeedMessage } from './useAssistant';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { fitPathToBudget, getPath } from '../store/messageTree';

/** Chars of context reserved for the reply (and any RAG injection). */
const SEED_RESERVE_CHARS = 1536;

/** Max seed chars for a thread's model (~4 chars/token, minus reserve). */
export function seedBudgetChars(thread: ChatThread): number {
  const model = getModelById(thread.modelId) ?? getModelById(DEFAULT_MODEL_ID)!;
  return Math.max(1024, model.practicalContextTokens * 4 - SEED_RESERVE_CHARS);
}

/**
 * Builds the session seed for a thread tip: root→tip path, trimmed from the
 * old end to the model's budget. Citations are intentionally not carried —
 * they stay on the stored nodes for display; the seed is model context only.
 */
export function buildSeed(thread: ChatThread, tipId: string | null): SeedMessage[] {
  const path = getPath(thread, tipId);
  return seedFromNodes(fitPathToBudget(path, seedBudgetChars(thread)));
}

export function seedFromNodes(path: MessageNode[]): SeedMessage[] {
  return path.map((n) => ({ role: n.role, content: n.content }));
}

/** Rough size estimate of a path in chars (for the adaptive RAG budget). */
export function estimatePathChars(path: MessageNode[]): number {
  return path.reduce((sum, n) => sum + n.content.length + 8, 0);
}
