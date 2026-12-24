export interface WebSearchTrace {
  provider: string;
  query: string;
  resultsCount: number;
  stale: boolean;
  /** True when no page passage made the block: the model saw snippets only. */
  snippetOnly?: boolean;
  latencyMs: number;
  error?: string;
}

export interface TokenBudgetTrace {
  maxTokens: number;
  systemTokens: number;
  factsTokens: number;
  summaryTokens: number;
  memoriesTokens: number;
  webTokens: number;
  totalPromptTokens: number;
  droppedSlots: string[];
}

export interface GenerationTrace {
  durationMs: number;
  tokensCount: number;
  tokensPerSec: number;
  semanticCacheHit: boolean;
  /** Time spent filling the KV cache before the first token (ms). */
  prefillMs?: number;
  /** Turn start → first streamed token (ms). The metric users actually feel. */
  timeToFirstTokenMs?: number;
  /** One-time model load attributed to this turn, when it happened (ms). */
  modelLoadMs?: number;
  /** Experimental n-gram speculation outcome for this turn. */
  speculation?: SpeculationTrace;
}

export interface SpeculationTrace {
  attempted: boolean;
  accepted: boolean;
  /** Words in the drafted prefix (roughly tokens saved when accepted). */
  draftWords: number;
  source: 'history' | 'web' | 'fact' | null;
  /** Extra verification/prefill cost (ms), including rejected attempts. */
  overheadMs: number;
}

export interface WritebackTrace {
  messageLogged: boolean;
  factsLearned: string[];
  summaryRolled: boolean;
}

export interface TurnTrace {
  id: string;
  threadId: string;
  timestamp: number;
  originalQuery: string;
  rewrittenQuery: string;
  intent: string;
  recalledFacts: string[];
  recalledMemories: string[];
  summaryUsed: boolean;
  webSearch: WebSearchTrace | null;
  tokenBudget: TokenBudgetTrace;
  generation: GenerationTrace;
  writeback: WritebackTrace;
  error: string | null;
}

const MAX_TRACES = 50;
const traces: TurnTrace[] = [];

export type TraceListener = (traces: TurnTrace[]) => void;

const listeners = new Set<TraceListener>();

function notify(): void {
  for (const cb of [...listeners]) {
    try {
      cb([...traces]);
    } catch {
      // A listener bug must never break trace logging for everyone else.
    }
  }
}

/**
 * Subscribes to trace changes (add/clear). Screens must use this (or
 * `useTurnTraces`) instead of calling `getTurnTraces()` during render, which
 * never refreshes.
 */
export function subscribeTurnTraces(cb: TraceListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function addTurnTrace(trace: TurnTrace): void {
  const existingIdx = traces.findIndex((t) => t.id === trace.id);
  if (existingIdx >= 0) {
    traces[existingIdx] = trace;
  } else {
    traces.unshift(trace);
    if (traces.length > MAX_TRACES) {
      traces.pop();
    }
  }
  notify();
}

export function getTurnTraces(threadId?: string): TurnTrace[] {
  if (!threadId) return [...traces];
  return traces.filter((t) => t.threadId === threadId);
}

export function getTraceById(id: string): TurnTrace | undefined {
  return traces.find((t) => t.id === id);
}

/**
 * Patches a trace's writeback section once the async write-back lands, so
 * the viewer shows what was actually learned/rolled instead of the
 * placeholder the turn wrote before the background task ran. Unknown ids
 * (evicted traces) are ignored.
 */
export function updateTurnTraceWriteback(id: string, patch: Partial<WritebackTrace>): boolean {
  const existing = traces.find((t) => t.id === id);
  if (!existing) return false;
  existing.writeback = { ...existing.writeback, ...patch };
  notify();
  return true;
}

export function clearTurnTraces(): void {
  traces.length = 0;
  notify();
}

export function exportTracesFormatted(): string {
  if (traces.length === 0) return 'No execution traces logged yet.';
  return traces
    .map((t) => {
      const date = new Date(t.timestamp).toLocaleString();
      return [
        `=== TURN TRACE [${t.id}] (${date}) ===`,
        `Thread: ${t.threadId}`,
        `Original Query: "${t.originalQuery}"`,
        `Rewritten Query: "${t.rewrittenQuery}" (Intent: ${t.intent})`,
        `Recalled Facts (${t.recalledFacts.length}): ${t.recalledFacts.join('; ') || 'None'}`,
        `Recalled Memories (${t.recalledMemories.length}): ${t.recalledMemories.join('; ') || 'None'}`,
        `Summary Used: ${t.summaryUsed ? 'Yes' : 'No'}`,
        `Web Search: ${
          t.webSearch
            ? `${t.webSearch.provider} | ${t.webSearch.resultsCount} results | ${t.webSearch.latencyMs}ms | Stale: ${t.webSearch.stale}${t.webSearch.snippetOnly ? ' | Snippets only' : ''}${t.webSearch.error ? ` | Error: ${t.webSearch.error}` : ''}`
            : 'None'
        }`,
        `Token Budget: Prompt ~${t.tokenBudget.totalPromptTokens} tok / Max ${t.tokenBudget.maxTokens} tok (Dropped: ${t.tokenBudget.droppedSlots.join(', ') || 'None'})`,
        `Generation: ${t.generation.durationMs}ms | ~${t.generation.tokensCount} tokens (~${t.generation.tokensPerSec.toFixed(1)} tok/s) | Cache Hit: ${t.generation.semanticCacheHit}`,
        t.generation.timeToFirstTokenMs !== undefined
          ? `Timing: prefill ${t.generation.prefillMs ?? 0}ms | TTFT ${t.generation.timeToFirstTokenMs}ms | load ${t.generation.modelLoadMs ?? 0}ms`
          : '',
        t.generation.speculation
          ? `Speculation: ${t.generation.speculation.accepted ? 'accepted' : t.generation.speculation.attempted ? 'rejected' : 'off'} | ${t.generation.speculation.draftWords} words | overhead ${t.generation.speculation.overheadMs}ms`
          : '',
        `Writeback: Logged: ${t.writeback.messageLogged} | Learned: ${t.writeback.factsLearned.join('; ') || 'None'} | Summary Rolled: ${t.writeback.summaryRolled}`,
        t.error ? `Error: ${t.error}` : 'Status: OK',
        '',
      ].join('\n');
    })
    .join('\n');
}
