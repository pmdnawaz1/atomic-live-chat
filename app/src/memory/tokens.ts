/**
 * Token counting for the context budget. On-device models here have no
 * exposed tokenizer, so this is the codebase's established ~4 chars/token
 * estimate (see `llm/seed.ts`), centralized so the budget math and the seed
 * math can't drift apart. Per-model calibration lives here too: once
 * real-device measurements exist, tune CHARS_PER_TOKEN_BY_MODEL.
 */

export const DEFAULT_CHARS_PER_TOKEN = 4;

const CHARS_PER_TOKEN_BY_MODEL: Record<string, number> = {
  lfm2_5_1_2b: 4,
  gemma4_e2b: 4,
  phi4_mini: 4,
};

export function charsPerToken(modelId?: string): number {
  return (modelId && CHARS_PER_TOKEN_BY_MODEL[modelId]) || DEFAULT_CHARS_PER_TOKEN;
}

export function estimateTokens(text: string, modelId?: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / charsPerToken(modelId)));
}

/** Cuts text to roughly `maxTokens`, ending at a word boundary with an ellipsis when trimmed. */
export function truncateToTokens(text: string, maxTokens: number, modelId?: string): string {
  if (maxTokens <= 0) return '';
  if (estimateTokens(text, modelId) <= maxTokens) return text;
  const maxChars = Math.max(0, maxTokens * charsPerToken(modelId) - 1);
  const cut = text.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > maxChars * 0.5 ? cut.slice(0, lastSpace) : cut).trimEnd();
  return `${trimmed}…`;
}
