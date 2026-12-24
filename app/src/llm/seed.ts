import { ChatThread, MessageNode } from '../types';
import type { SeedMessage } from './useAssistant';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { fitPathToBudget, getPath } from '../store/messageTree';
import { CHARS_PER_TOKEN, REPLY_RESERVE_TOKENS } from './generation';

/**
 * Max seed chars for a thread's model. Uses the same chars/token rate and
 * reply reserve as the engine's own budgeting (generation.ts) — when the
 * seeder assumed a cheaper rate than the engine, seeds could still overflow
 * the KV cache the engine enforces.
 */
export function seedBudgetChars(thread: ChatThread): number {
  const model = getModelById(thread.modelId) ?? getModelById(DEFAULT_MODEL_ID)!;
  return Math.max(
    1024,
    Math.floor((model.practicalContextTokens - REPLY_RESERVE_TOKENS) * CHARS_PER_TOKEN)
  );
}

/**
 * Builds the session seed for a thread tip: root→tip path, trimmed from the
 * old end to the model's budget. Citations are intentionally not carried —
 * they stay on the stored nodes for display; the seed is model context only.
 */
export function buildSeed(thread: ChatThread, tipId: string | null): SeedMessage[] {
  const path = getPath(thread, tipId);
  const budget = seedBudgetChars(thread);
  const kept = fitPathToBudget(path, budget);
  let spare = Math.max(0, budget - estimatePathChars(kept));
  const seed = seedFromNodes(kept);
  for (let i = kept.length - 1; i >= 0 && spare > 2; i--) {
    const block = kept[i]!.attachment?.block;
    if (!block || kept[i]!.role !== 'user') continue;
    const prefix = block.slice(0, spare - 2) + '\n\n';
    seed[i] = { role: 'user', content: prefix + kept[i]!.content };
    spare -= prefix.length;
  }
  return seed;
}

function seedFromNodes(path: MessageNode[]): SeedMessage[] {
  return path.map((n) => ({ role: n.role, content: n.content }));
}

/** Rough size estimate of a path in chars (for the adaptive RAG budget). */
export function estimatePathChars(path: MessageNode[]): number {
  return path.reduce((sum, n) => sum + n.content.length + 8, 0);
}
