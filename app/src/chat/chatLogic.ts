import type { AlertButton } from 'react-native';
import type { ChatThread, SearchResult } from '../types';
import { slotBudgets, type ContextOutput } from '../memory/context';
import type { IntentKind } from '../memory/rewrite';
import { estimateTokens, truncateToTokens } from '../memory/tokens';
import { selectRelevantPassages } from '../search/passages';
import type { GenerationTrace, TurnTrace, WebSearchTrace } from '../logging/traceLogger';

/**
 * Pure chat-UI logic shared by AssistantSession and its sheets/bars. Kept free
 * of react-native runtime imports so it stays unit-testable under plain jest.
 */

/** A new turn may start only on a ready engine with no turn already in flight. */
export function canStartTurn(isReady: boolean, sending: boolean): boolean {
  return isReady && !sending;
}

/** A paste that grows the input by this much at once is treated as a long paste. */
export const LONG_PASTE_CHARS = 400;

/**
 * Long-paste delta for the composer's "Pasted text · N chars" chip: the number
 * of chars just added, or null when this keystroke batch is ordinary typing.
 */
export function longPasteDelta(
  prevLen: number,
  nextLen: number,
  threshold: number = LONG_PASTE_CHARS
): number | null {
  const delta = nextLen - prevLen;
  return delta > threshold ? delta : null;
}

/** Display host for a result URL (drops a literal "www." prefix only). */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** History search matches thread titles and every message's contents. */
export function threadMatchesQuery(thread: ChatThread, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (thread.title.toLowerCase().includes(q)) return true;
  return Object.values(thread.nodes).some((n) => n.content.toLowerCase().includes(q));
}

/** Confirm/cancel buttons for the destructive thread-delete alert. */
export function deleteThreadAlertButtons(onConfirm: () => void): AlertButton[] {
  return [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ];
}

/** Auto-scroll sticks while the list is within this many px of the bottom. */
export const STICK_TO_BOTTOM_PX = 240;

/** True when content-size/stream flushes may pull the list to the bottom. */
export function shouldStickToBottom(
  distanceFromBottom: number,
  threshold: number = STICK_TO_BOTTOM_PX
): boolean {
  return distanceFromBottom <= threshold;
}

/** Progress-bar animation: indeterminate activity loops, determinate settles. */
export function downloadBarAnimation(
  progress: number,
  indeterminate?: boolean
): { targetPct: number; loop: boolean; durationMs: number } {
  if (indeterminate) return { targetPct: 100, loop: true, durationMs: 1200 };
  return {
    targetPct: Math.max(0, Math.min(1, progress)) * 100,
    loop: false,
    durationMs: 200,
  };
}

/**
 * Canvas preview is inline model-generated HTML, so it may never navigate
 * anywhere: lock the WebView origin whitelist to about:blank.
 */
export const CANVAS_ORIGIN_WHITELIST: string[] = ['about:blank'];

/** True when the canvas draft differs from the block it was opened with. */
export function hasUnsavedCanvasEdits(initialText: string, text: string): boolean {
  return initialText !== text;
}

/**
 * Presence-only callback comparison for the memoized message bubble: action
 * availability (regenerate while streaming, version nav) must propagate, but
 * the parent's per-render closures must not defeat memoization.
 */
export function sameCallbackPresence(a: unknown, b: unknown): boolean {
  return (a == null) === (b == null);
}

/** User-facing copy for an export failure of unknown shape. */
export function exportFailureMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return 'Could not export this chat.';
}

/** User-facing copy for a web-search failure of unknown shape. */
export function formatSearchError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return 'Search failed. Please try again.';
}

/** Minimum path length worth compacting (below this there is nothing to fold). */
export const MIN_COMPACT_PATH_LENGTH = 4;

/** Why a manual compact request cannot run right now, if it cannot. */
export function compactBlockReason(opts: {
  ready: boolean;
  sending: boolean;
  pathLength: number;
}): 'busy' | 'too-short' | null {
  if (!opts.ready || opts.sending) return 'busy';
  if (opts.pathLength < MIN_COMPACT_PATH_LENGTH) return 'too-short';
  return null;
}

/** Staged attachment/sheet/canvas context must confirm before overwriting. */
export function needsPendingContextConfirm(
  existing: { label: string; block: string } | null
): boolean {
  return existing !== null;
}

/**
 * A fresh send-to-chat replaces whatever is staged; anything else (including
 * cleared route params) keeps the staged value.
 */
export function adoptIncomingPendingContext(
  staged: { label: string; block: string } | null,
  incoming: { label: string; block: string } | null
): { label: string; block: string } | null {
  return incoming ?? staged;
}

/** Pending-context block for a fully fetched page. */
export function buildPageContextBlock(
  result: SearchResult,
  body: string
): { label: string; block: string } {
  return {
    label: result.title,
    block: `Saved page for context — ${result.title} (${result.url}):\n${body}`,
  };
}

/** Pending-context fallback block when the page fetch fails (snippet only). */
export function buildSnippetContextBlock(result: SearchResult): { label: string; block: string } {
  return {
    label: result.title,
    block: `Saved reference — ${result.title} (${result.url}): ${result.snippet}`,
  };
}

/**
 * Grounding runs only when the toggle arms it AND the turn needs live data.
 * A web_search intent alone must never send queries off-device while the
 * toggle is off — and with the toggle on, a plain chat turn must not pay
 * for a search it will not use. `forced` is the explicit user override
 * (globe switched on with a draft ready): it searches regardless of intent.
 */
export function shouldGroundTurn(
  groundingArmed: boolean,
  intent: IntentKind,
  forced = false
): boolean {
  return groundingArmed && (forced || intent === 'web_search');
}

/**
 * Grounding block budget in chars, scaled to the model's remaining room: when
 * room is tightest the web slot sheds instead of forcing a minimum in.
 */
export function groundingBudgetChars(roomTokens: number): number {
  return Math.max(0, slotBudgets(roomTokens).web * 4);
}

/**
 * Citations may only cite text the model saw: when the token budget drops the
 * web slot, its citations go too.
 */
export function citationsWithinBudget(
  citations: SearchResult[] | undefined,
  webBlock: string | undefined
): SearchResult[] | undefined {
  return webBlock ? citations : undefined;
}

/**
 * Trims staged attachment/page text to the tokens left under the cap. The
 * budgeted builder never sees the attachment (it is composed afterwards), so
 * without this trim a large staged file overflows the context.
 */
export function fitAttachmentToBudget(
  block: string | undefined,
  usedTokens: number,
  capTokens: number
): string | undefined {
  if (!block) return undefined;
  const spare = capTokens - usedTokens;
  if (estimateTokens(block) <= spare) return block;
  return spare > 0 ? truncateToTokens(block, spare) : undefined;
}

/** Execution-trace entry for the turn's grounding, with measured latency. */
export function buildWebSearchTrace(opts: {
  provider: string;
  query: string;
  resultsCount: number;
  stale: boolean;
  snippetOnly?: boolean;
  startedAt: number;
  endedAt: number;
  error?: string;
}): WebSearchTrace {
  return {
    provider: opts.provider,
    query: opts.query,
    resultsCount: opts.resultsCount,
    stale: opts.stale,
    snippetOnly: opts.snippetOnly,
    latencyMs: Math.max(0, opts.endedAt - opts.startedAt),
    error: opts.error,
  };
}

/**
 * Use-in-chat body: the page's query-relevant passages, not its raw head
 * (navigation and banners).
 */
export function buildRankedPageBlock(
  result: SearchResult,
  pageText: string,
  query: string,
  budgetChars = 2000
): { label: string; block: string } {
  return buildPageContextBlock(result, selectRelevantPassages(pageText, query, budgetChars));
}

/**
 * A regenerate/edit resume is waiting on the engine: a resume was requested
 * (autoSend/target node) but the session is not ready yet (and did not fail).
 */
export function isResumingTurn(opts: {
  autoSend?: string;
  targetNodeId?: string;
  isReady: boolean;
  error: unknown;
}): boolean {
  return (!!opts.autoSend || !!opts.targetNodeId) && !opts.isReady && !opts.error;
}

/**
 * Reader mode: messages longer than this get an "Open in reader" action that
 * shows the single message full-screen, without the surrounding chat chrome.
 * ~250 words — a few phone screens, where in-place reading gets tedious.
 */
export const READER_MIN_CHARS = 1500;

/** True when the message is long enough to deserve the full-screen reader. */
export function shouldOfferReader(content: string): boolean {
  return content.trim().length > READER_MIN_CHARS;
}

/** Synthetic trace id for a turn that failed before producing a message node. */
export function failedTurnTraceId(threadId: string, startTime: number): string {
  return `failed-${threadId}-${startTime}`;
}

/**
 * Measured token estimate for budgeted text lines: the summed chars at the
 * trace's ~4 chars/token rate (same convention as the summary/web slots) —
 * not a count*constant guess that reports the same number for any content.
 */
export function sumSlotTokens(texts: readonly string[] | undefined): number {
  return (texts ?? []).reduce((n, t) => n + t.length / 4, 0);
}

export interface TurnTraceInput {
  id: string;
  threadId: string;
  timestamp: number;
  durationMs: number;
  originalQuery: string;
  rewrittenQuery: string;
  intent: string;
  recalledFacts: string[];
  recalledMemories: string[];
  summaryUsed: boolean;
  webSearch: WebSearchTrace | null;
  room: number;
  systemTokens: number;
  ctx?: ContextOutput;
  finalText: string;
  semanticCacheHit: boolean;
  prefillMs?: number;
  timeToFirstTokenMs?: number;
  modelLoadMs?: number;
  speculation?: GenerationTrace['speculation'];
}

/** Builds the execution trace for a completed turn (mirrors the new-turn shape). */
export function buildTurnTrace(input: TurnTraceInput): TurnTrace {
  const estTokens = Math.ceil(input.finalText.length / 4);
  return {
    id: input.id,
    threadId: input.threadId,
    timestamp: input.timestamp,
    originalQuery: input.originalQuery,
    rewrittenQuery: input.rewrittenQuery,
    intent: input.intent,
    recalledFacts: input.recalledFacts,
    recalledMemories: input.recalledMemories,
    summaryUsed: input.summaryUsed,
    webSearch: input.webSearch,
    tokenBudget: {
      maxTokens: input.room,
      systemTokens: input.systemTokens,
      factsTokens: sumSlotTokens(input.ctx?.pinnedFacts),
      summaryTokens: input.ctx?.summary ? input.ctx.summary.length / 4 : 0,
      memoriesTokens: sumSlotTokens(input.ctx?.memories),
      webTokens: input.ctx?.webBlock ? input.ctx.webBlock.length / 4 : 0,
      totalPromptTokens: input.ctx?.totalTokens ?? 0,
      droppedSlots: input.ctx?.dropped ?? [],
    },
    generation: {
      durationMs: input.durationMs,
      tokensCount: estTokens,
      tokensPerSec: input.durationMs > 0 ? (estTokens / input.durationMs) * 1000 : 0,
      semanticCacheHit: input.semanticCacheHit,
      prefillMs: input.prefillMs,
      timeToFirstTokenMs: input.timeToFirstTokenMs,
      modelLoadMs: input.modelLoadMs,
      speculation: input.speculation,
    },
    writeback: {
      messageLogged: true,
      factsLearned: [],
      summaryRolled: false,
    },
    error: null,
  };
}

/** Turn a wait since a turn began into "12s" / "1m 5s". */
export function formatWaitDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}
