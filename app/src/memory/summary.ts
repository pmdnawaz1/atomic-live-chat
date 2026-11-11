/**
 * Rolling summary (short-term tier): when the recent-turn window fills, the
 * oldest turns are summarized in the background and a marker
 * (`covers_upto_msg`) advances past them. The extractive fallback below keeps
 * the pipeline working with no model call; the app injects a tiny on-device
 * summarizer for better prose when one is loaded.
 */

export interface SummaryTurn {
  role: string;
  content: string;
}

/** First sentence of each turn, oldest first, within `maxChars`. Names and decisions survive. */
export function extractiveSummary(turns: SummaryTurn[], maxChars = 600): string {
  const sentences: string[] = [];
  let used = 0;
  for (const t of turns) {
    const first = t.content
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean)[0];
    if (!first) continue;
    const line = `${t.role}: ${first}`;
    if (used + line.length > maxChars) {
      if (sentences.length === 0) return `${line.slice(0, Math.max(0, maxChars - 1))}…`;
      break;
    }
    sentences.push(line);
    used += line.length + 1;
  }
  return sentences.join(' ');
}

export function buildSummaryPrompt(prev: string | undefined, turns: SummaryTurn[]): string {
  const transcript = turns
    .map((t) => `${t.role}: ${t.content}`)
    .join('\n')
    .slice(-4000);
  return prev
    ? `Update this conversation summary with the new turns below. Keep names, decisions, and open questions. Reply with only the updated summary.\n\nCurrent summary: ${prev}\n\nNew turns:\n${transcript}`
    : `Summarize this conversation in a few sentences, keeping names, decisions, and open questions. Reply with only the summary:\n\n${transcript}`;
}

/**
 * Budget cut that keeps the FRONT (oldest material) on a word boundary. A
 * rolling summary exists to preserve what already left the recent-turn
 * window — evicting oldest-first would delete exactly the turns nothing else
 * remembers, and a raw slice() cuts mid-word ("istant: …").
 */
export function truncateSummary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, Math.max(0, maxChars - 1));
  const boundary = cut.lastIndexOf(' ');
  return `${boundary > 0 ? cut.slice(0, boundary) : cut}…`;
}

/**
 * Merges `prev` with newly covered turns. Pure extractive merge: the previous
 * summary is kept whole and new first-sentences append; over budget the tail
 * (newest-covered, adjacent to the live window) sheds first so the oldest
 * turns — introductions, names, early decisions — survive.
 */
export function rollSummary(
  prev: string | undefined,
  newlyCovered: SummaryTurn[],
  maxChars = 1200
): string {
  const addition = extractiveSummary(newlyCovered, maxChars);
  if (!prev) return addition;
  if (!addition) return truncateSummary(prev, maxChars);
  return truncateSummary(`${prev} ${addition}`, maxChars);
}

/**
 * Summarizes via the injected LLM when available, extractive otherwise (and
 * on LLM failure — a failed summary must never break the turn).
 */
export async function summarizeAsync(
  prev: string | undefined,
  turns: SummaryTurn[],
  opts: { maxChars?: number; llmSummarize?: (prompt: string) => Promise<string> } = {}
): Promise<string> {
  const maxChars = opts.maxChars ?? 1200;
  if (opts.llmSummarize && turns.length > 0) {
    try {
      const out = (await opts.llmSummarize(buildSummaryPrompt(prev, turns))).trim();
      if (out) return truncateSummary(out, maxChars);
    } catch {
      // Fall through to extractive.
    }
  }
  return rollSummary(prev, turns, maxChars);
}
