import { extractAndStoreGraph, planMultiHopQuery, retrieveGraphEvidence } from './graph';
/**
 * Per-message pipeline glue (docs/memory-pipeline.md "Per-message pipeline"): the six
 * steps as composable functions with every external call injected, so
 * AssistantSession stays thin and each step is unit-testable without an
 * engine. A null db degrades gracefully to no-memory / no-cache behavior —
 * the app keeps chatting.
 */

import { MemoryDb } from './store';
import { Embedder, cachedEmbed } from './embed';
import { HistoryTurn, IntentKind, classifyWithFallback, rewriteFollowUp } from './rewrite';
import { summarizeAsync } from './summary';
import { recallMemoryTexts } from './recall';
import { isTimeSensitive } from './caches';
import { ExtractedFact, learnFacts } from './facts';
import { estimateTokens } from './tokens';
import { searchKey } from './hash';
import { probe } from '../logging/probes';

// ---- Steps 1–4: load state, rewrite + classify, retrieve, plan ----

export interface TurnPlan {
  rewritten: string;
  didRewrite: boolean;
  intent: IntentKind;
  memories: string[];
  summary?: string;
  /** Durable facts as "key: value" lines, for the pinned-facts slot. */
  facts: string[];
}

/** Most recent user turn: a follow-up inherits its topic's freshness, nothing else does. */
function topicContextFor(history: HistoryTurn[], didRewrite: boolean): string {
  if (!didRewrite) return '';
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]!.role === 'user') return history[i]!.content;
  }
  return '';
}

/**
 * Steps 1–4 in one call: rewrite the follow-up, classify the intent, recall
 * memories and load the rolling summary in parallel. Never throws on store
 * failures — retrieval degrades to empty context, never a broken turn.
 */
export async function planTurn(opts: {
  text: string;
  history: HistoryTurn[];
  db: MemoryDb | null;
  embedder: Embedder;
  sessionId: string;
  memoryLimit?: number;
  /** Optional LLM second opinion for rules-unsure intents (see `rewrite.ts`). */
  llmClassify?: (text: string) => Promise<IntentKind>;
}): Promise<TurnPlan> {
  const { query, rewritten } = rewriteFollowUp(opts.text, opts.history);
  const { intent } = await classifyWithFallback(
    {
      original: opts.text,
      rewritten: query,
      topicContext: topicContextFor(opts.history, rewritten),
    },
    opts.llmClassify
  );

  let memories: string[] = [];
  let summary: string | undefined;
  let facts: string[] = [];
  if (opts.db) {
    const db = opts.db;
    const limit = opts.memoryLimit ?? (intent === 'memory_recall' ? 5 : 3);
    try {
      memories =
        opts.embedder.dim === db.vectorDim
          ? await recallMemoryTexts(db, opts.embedder, { query, limit })
          : db.recall({ text: query, limit }).map((c) => c.text);
    } catch {
      memories = [];
    }
    try {
      summary = db.getSummary(opts.sessionId)?.text;
    } catch {
      summary = undefined;
    }
    try {
      facts = db.listFacts().map((f) => `${f.key}: ${f.value}`);
    } catch {
      facts = [];
    }
    try {
      const plan = planMultiHopQuery(query);
      const evidence = retrieveGraphEvidence(db, plan, limit);
      if (evidence.triplets.length > 0) {
        const graphFacts = evidence.triplets.map(
          (t) => `[graph] ${t.subject} ${t.predicate} ${t.object}`
        );
        facts = [...facts, ...graphFacts];
      }
    } catch {
      // Graph retrieval failed: keep the durable facts already loaded above.
    }
  }
  return { rewritten: query, didRewrite: rewritten, intent, memories, summary, facts };
}

// ---- Semantic response cache (never for time-sensitive intents) ----

export const SEMANTIC_SIMILARITY_THRESHOLD = 0.95;
export const SEMANTIC_MAX_AGE_S = 10 * 60;

/**
 * A near-duplicate recent answer, or undefined. Web-search intents and
 * time-sensitive queries (prices, scores, news) never read this cache.
 */
export async function checkSemanticCache(opts: {
  db: MemoryDb | null;
  embedder: Embedder;
  query: string;
  intent: IntentKind;
  threshold?: number;
  maxAgeS?: number;
  now?: number;
}): Promise<{ reply: string; query: string; similarity: number } | undefined> {
  if (!opts.db || opts.intent === 'web_search' || isTimeSensitive(opts.query)) return undefined;
  if (opts.embedder.dim !== opts.db.vectorDim) return undefined;
  try {
    const vec = await cachedEmbed(opts.db, opts.embedder, opts.query, opts.now);
    return (
      opts.db.findSemanticReply(
        vec,
        opts.threshold ?? SEMANTIC_SIMILARITY_THRESHOLD,
        opts.maxAgeS ?? SEMANTIC_MAX_AGE_S,
        opts.now
      ) ?? undefined
    );
  } catch {
    return undefined;
  }
}

/** Stores a fresh reply for near-duplicate reuse. Same time-sensitivity ban as reads. */
export async function storeSemanticReply(opts: {
  db: MemoryDb | null;
  embedder: Embedder;
  query: string;
  intent: IntentKind;
  reply: string;
  now?: number;
}): Promise<void> {
  if (!opts.db || !opts.reply.trim()) return;
  if (opts.intent === 'web_search' || isTimeSensitive(opts.query)) return;
  if (opts.embedder.dim !== opts.db.vectorDim) return;
  try {
    const vec = await cachedEmbed(opts.db, opts.embedder, opts.query, opts.now);
    opts.db.putSemanticReply({
      qhash: searchKey(opts.query),
      query: opts.query,
      intent: opts.intent,
      embedding: vec,
      reply: opts.reply,
      now: opts.now,
    });
  } catch {
    // Cache writes never break the turn.
  }
}

// ---- Step 6: background write-back ----

/**
 * Rolls the summary forward when the log outgrows the recent-turn window:
 * everything older than the last `windowTurns` messages folds into the
 * rolling summary and the marker advances. Returns whether it rolled.
 */
export async function maybeRollSummary(
  db: MemoryDb,
  sessionId: string,
  opts: { windowTurns?: number; llmSummarize?: (prompt: string) => Promise<string> } = {}
): Promise<boolean> {
  const windowTurns = opts.windowTurns ?? 20;
  const total = db.messageCount(sessionId);
  const prev = db.getSummary(sessionId);
  const covered = prev?.covers_upto_msg ?? 0;
  if (total - covered <= windowTurns) return false;
  const all = db.replay(sessionId);
  const cutoff = all[all.length - windowTurns - 1];
  if (!cutoff) return false;
  const newlyCovered = all.filter((m) => m.id <= cutoff.id && m.id > covered);
  if (newlyCovered.length === 0) return false;
  const text = await summarizeAsync(
    prev?.text,
    newlyCovered.map((m) => ({ role: m.role, content: m.content })),
    { llmSummarize: opts.llmSummarize }
  );
  db.saveSummary(sessionId, text, cutoff.id);
  return true;
}

export interface WriteBackResult {
  /** Null when skipUserSide left the already-logged user turn untouched. */
  userMsgId: number | null;
  learned: ExtractedFact[];
  rolledSummary: boolean;
}

/**
 * Step 6, run off the interaction path (see `background.ts`): stores the
 * turn, embeds it, extracts new facts, rolls the summary when the window
 * fills, and enforces table caps. Each sub-step is independently guarded so
 * one failure cannot lose the rest.
 */
export async function writeBackTurn(opts: {
  db: MemoryDb;
  embedder: Embedder;
  sessionId: string;
  userText: string;
  assistantText: string;
  now?: number;
  llmSummarize?: (prompt: string) => Promise<string>;
  windowTurns?: number;
  /**
   * Regenerated reply: the user turn is already logged from the original turn,
   * so only the new assistant side is persisted (no duplicate log rows,
   * chunks, or user facts).
   */
  skipUserSide?: boolean;
}): Promise<WriteBackResult> {
  const { db, sessionId } = opts;
  const now = opts.now ?? Date.now();
  const learned: ExtractedFact[] = [];
  let rolledSummary = false;

  const userMsgId: number | null = opts.skipUserSide
    ? null
    : db.logMessage(sessionId, 'user', opts.userText, estimateTokens(opts.userText), now);
  const assistantMsgId = db.logMessage(
    sessionId,
    'assistant',
    opts.assistantText,
    estimateTokens(opts.assistantText),
    now
  );

  try {
    if (userMsgId !== null) {
      let chunkId: number | undefined;
      if (opts.embedder.dim === db.vectorDim) {
        const vec = await cachedEmbed(db, opts.embedder, opts.userText, now);
        chunkId = db.addChunk('turn', opts.userText, userMsgId, now);
        db.setChunkEmbedding(chunkId, vec);
      } else {
        chunkId = db.addChunk('turn', opts.userText, userMsgId, now);
      }
      extractAndStoreGraph(db, opts.userText, userMsgId, chunkId, now);
    }
    // The assistant side becomes a chunk too, or recall misses
    // assistant-supplied info (names, figures, decisions).
    let assistantChunkId: number | undefined;
    if (opts.assistantText.trim()) {
      if (opts.embedder.dim === db.vectorDim) {
        const assistantVec = await cachedEmbed(db, opts.embedder, opts.assistantText, now);
        assistantChunkId = db.addChunk('turn', opts.assistantText, assistantMsgId, now);
        db.setChunkEmbedding(assistantChunkId, assistantVec);
      } else {
        assistantChunkId = db.addChunk('turn', opts.assistantText, assistantMsgId, now);
      }
    }
    extractAndStoreGraph(db, opts.assistantText, assistantMsgId, assistantChunkId, now);
  } catch {
    // Retrieval degrades; the log above is intact.
  }

  try {
    if (userMsgId !== null) {
      learned.push(...learnFacts(db, opts.userText, userMsgId, now));
    }
    learned.push(...learnFacts(db, opts.assistantText, userMsgId, now));
  } catch {
    // Facts are a bonus, not the turn.
  }

  try {
    rolledSummary = await maybeRollSummary(db, sessionId, {
      windowTurns: opts.windowTurns,
      llmSummarize: opts.llmSummarize,
    });
  } catch {
    rolledSummary = false;
  }

  try {
    db.pruneChunks();
    db.pruneSearchCache(now);
    db.pruneMessages(sessionId);
    db.pruneGraph();
  } catch {
    // Caps can wait for the next turn.
  }

  probe('memory.writeback', true, `${learned.length} facts${rolledSummary ? ', rolled' : ''}`);
  return { userMsgId, learned, rolledSummary };
}
