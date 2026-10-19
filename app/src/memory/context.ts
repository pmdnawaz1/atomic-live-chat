/**
 * Fixed token-budget context builder (docs/memory-pipeline.md "Memory and context").
 * Slots for a 4,096-token context, scaled linearly to the active model:
 *
 *   system prompt + pinned facts  500   never dropped
 *   recent turns                 1000   trimmed oldest-first (latest always kept)
 *   rolling summary               400   shortened, then dropped
 *   recalled memories             600   dropped last, lowest-ranked first
 *   web snippets                 1000   dropped before memories
 *   reply reserve                 600   never spent
 *
 * Fill starts with everything and sheds in drop order until the budget fits,
 * so the caller never appends unbounded context.
 */

import { estimateTokens, truncateToTokens } from './tokens';

export interface ContextTurn {
  role: string;
  content: string;
}

export interface ContextInput {
  contextTokens: number;
  systemPrompt: string;
  pinnedFacts: string[];
  recentTurns: ContextTurn[];
  summary?: string;
  /** Ranked best-first; lowest-ranked drops first. */
  memories: string[];
  webBlock?: string;
  reserveTokens?: number;
}

export type DroppedSlot = 'recent' | 'summary' | 'web' | 'memories';

export interface ContextOutput {
  systemPrompt: string;
  pinnedFacts: string[];
  recentTurns: ContextTurn[];
  summary?: string;
  memories: string[];
  webBlock?: string;
  totalTokens: number;
  dropped: DroppedSlot[];
}

const BASE_BUDGET: Record<
  'system' | 'recent' | 'summary' | 'memories' | 'web' | 'reserve',
  number
> = {
  system: 500,
  recent: 1000,
  summary: 400,
  memories: 600,
  web: 1000,
  reserve: 600,
};

/** Per-slot token caps scaled to the active context window. Exported for the bench script. */
export function slotBudgets(
  contextTokens: number,
  reserveTokens = BASE_BUDGET.reserve
): Record<string, number> {
  const scale = contextTokens / 4096;
  return {
    system: Math.floor(BASE_BUDGET.system * scale),
    recent: Math.floor(BASE_BUDGET.recent * scale),
    summary: Math.floor(BASE_BUDGET.summary * scale),
    memories: Math.floor(BASE_BUDGET.memories * scale),
    web: Math.floor(BASE_BUDGET.web * scale),
    cap: Math.max(256, contextTokens - reserveTokens),
  };
}

function countTurns(turns: ContextTurn[]): number {
  return turns.reduce((n, t) => n + estimateTokens(t.content) + 2, 0);
}

export function buildContext(input: ContextInput): ContextOutput {
  const budgets = slotBudgets(input.contextTokens, input.reserveTokens);
  const dropped: DroppedSlot[] = [];

  let recentTurns = [...input.recentTurns];
  let summary = input.summary;
  let memories = [...input.memories];
  let webBlock = input.webBlock;
  let pinnedFacts = Array.from(new Set(input.pinnedFacts)).sort();

  // Cap pinned facts to system budget slot up front so they don't consume web/memory budgets
  const sysTokens = estimateTokens(input.systemPrompt);
  const factsCap = Math.max(128, budgets.system - sysTokens);
  let factsTokens = pinnedFacts.reduce((n, f) => n + estimateTokens(f) + 1, 0);
  while (factsTokens > factsCap && pinnedFacts.length > 0) {
    pinnedFacts.pop();
    factsTokens = pinnedFacts.reduce((n, f) => n + estimateTokens(f) + 1, 0);
  }

  const total = () =>
    estimateTokens(input.systemPrompt) +
    pinnedFacts.reduce((n, f) => n + estimateTokens(f) + 1, 0) +
    countTurns(recentTurns) +
    (summary ? estimateTokens(summary) : 0) +
    memories.reduce((n, m) => n + estimateTokens(m) + 1, 0) +
    (webBlock ? estimateTokens(webBlock) : 0);

  // Shed in drop order until the cap fits.
  let guard = 10000;
  while (total() > budgets.cap && guard-- > 0) {
    if (recentTurns.length > 1) {
      recentTurns.shift();
      if (!dropped.includes('recent')) dropped.push('recent');
      continue;
    }
    if (summary && summary.length > 0) {
      const half = Math.floor(summary.length / 2);
      summary = half < 50 ? undefined : summary.slice(-half);
      if (!dropped.includes('summary')) dropped.push('summary');
      continue;
    }
    if (webBlock) {
      webBlock = undefined;
      dropped.push('web');
      continue;
    }
    if (memories.length > 0) {
      memories.pop();
      if (!dropped.includes('memories')) dropped.push('memories');
      continue;
    }
    break;
  }

  // Still over: only system + pinned facts + the latest turn remain. Truncate
  // pinned facts (never the system prompt), then the latest turn as a last resort.
  guard = 1000;
  while (total() > budgets.cap && pinnedFacts.length > 0 && guard-- > 0) {
    pinnedFacts.pop();
  }
  if (total() > budgets.cap && recentTurns.length > 0) {
    const last = recentTurns[recentTurns.length - 1]!;
    const over = total() - budgets.cap;
    last.content = truncateToTokens(
      last.content,
      Math.max(16, estimateTokens(last.content) - over)
    );
    if (!dropped.includes('recent')) dropped.push('recent');
  }

  return {
    systemPrompt: input.systemPrompt,
    pinnedFacts,
    recentTurns,
    summary,
    memories,
    webBlock,
    totalTokens: total(),
    dropped,
  };
}

/**
 * Prefix-stable assembly order for the composed prompt: system, facts,
 * summary, then volatile items (memories, web) last, so the model's KV cache
 * reuses the common prefix across turns. Recent turns ride in the engine's
 * own history, not in this block.
 */
export function orderContextBlocks(output: ContextOutput): string[] {
  const blocks: string[] = [];
  if (output.pinnedFacts.length > 0) {
    blocks.push(
      `Things to remember about me:\n${output.pinnedFacts.map((f) => `- ${f}`).join('\n')}`
    );
  }
  if (output.summary) blocks.push(`Conversation so far:\n${output.summary}`);
  if (output.memories.length > 0)
    blocks.push(`Relevant memories:\n${output.memories.map((m) => `- ${m}`).join('\n')}`);
  if (output.webBlock) blocks.push(output.webBlock);
  return blocks;
}
