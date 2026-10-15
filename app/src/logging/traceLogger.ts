export interface WebSearchTrace {
  provider: string;
  query: string;
  resultsCount: number;
  stale: boolean;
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
}

export function getTurnTraces(threadId?: string): TurnTrace[] {
  if (!threadId) return [...traces];
  return traces.filter((t) => t.threadId === threadId);
}

export function getTraceById(id: string): TurnTrace | undefined {
  return traces.find((t) => t.id === id);
}

export function clearTurnTraces(): void {
  traces.length = 0;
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
            ? `${t.webSearch.provider} | ${t.webSearch.resultsCount} results | ${t.webSearch.latencyMs}ms | Stale: ${t.webSearch.stale}${t.webSearch.error ? ` | Error: ${t.webSearch.error}` : ''}`
            : 'None'
        }`,
        `Token Budget: Prompt ~${t.tokenBudget.totalPromptTokens} tok / Max ${t.tokenBudget.maxTokens} tok (Dropped: ${t.tokenBudget.droppedSlots.join(', ') || 'None'})`,
        `Generation: ${t.generation.durationMs}ms | ~${t.generation.tokensCount} tokens (~${t.generation.tokensPerSec.toFixed(1)} tok/s) | Cache Hit: ${t.generation.semanticCacheHit}`,
        `Writeback: Logged: ${t.writeback.messageLogged} | Learned: ${t.writeback.factsLearned.join('; ') || 'None'} | Summary Rolled: ${t.writeback.summaryRolled}`,
        t.error ? `Error: ${t.error}` : 'Status: OK',
        '',
      ].join('\n');
    })
    .join('\n');
}
