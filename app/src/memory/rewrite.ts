/**
 * Pipeline step 2 (docs/memory-pipeline.md): turn a follow-up into a standalone query,
 * then label the intent. Rules first; the async classifier below calls a tiny
 * LLM only when the rules are unsure (a plain question that matched no
 * pattern). Sync by default so retrieval never waits on the model.
 */

import { needsLiveGrounding } from '../search/grounding';
import { queryTerms } from '../search/passages';

export type IntentKind = 'chat' | 'web_search' | 'memory_recall' | 'tool_action';

export interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface RewriteResult {
  /** Standalone query: the original text when no rewrite applied. */
  query: string;
  rewritten: boolean;
}

const PERSON_PRONOUNS = ['he', 'him', 'his', 'she', 'her'];
const THING_PRONOUNS = ['it', 'its', 'they', 'them', 'their', 'that', 'those', 'this'];
const PRONOUN_RE = new RegExp(`\\b(${[...PERSON_PRONOUNS, ...THING_PRONOUNS].join('|')})\\b`, 'i');
const PERSON_RE = new RegExp(`\\b(${PERSON_PRONOUNS.join('|')})\\b`, 'gi');
const THING_RE = new RegExp(`\\b(${THING_PRONOUNS.join('|')})\\b`, 'gi');

const CONTINUATION_RE = /^(and|what about|how about)\b/i;
const ATTR_FOLLOWUP_RE = /^(what about|how about)\s+(its|their)\s+([a-z][a-z-]*)\s*\??$/i;

/** Content words of the most recent user turn, capped — the topic a follow-up attaches to. */
export function extractTopic(history: HistoryTurn[]): string {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]!.role === 'user') {
      return queryTerms(history[i]!.content).slice(0, 6).join(' ');
    }
  }
  return '';
}

/**
 * Last capitalized phrase of the most recent assistant turn ("Sang-il Lee"),
 * for person pronouns. Falls back to the topic when there is none.
 */
export function extractEntity(history: HistoryTurn[]): string {
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i]!;
    if (turn.role !== 'assistant') continue;
    const matches = turn.content.match(/[A-Z][\w-]*(?:\s+[A-Z][\w-]*)*/g) ?? [];
    const sane = matches.filter((m) => m.length > 1 && m.toLowerCase() !== 'i');
    if (sane.length > 0) return sane[sane.length - 1]!;
  }
  return extractTopic(history);
}

/**
 * Rules R1–R3:
 * R1 "what about its price?" → "<topic> price" (attribute follow-up);
 * R2 short message with a pronoun → pronoun replaced by entity (person) or
 *    topic (thing): "What else did he direct?" → "What else did Sang-il Lee direct?";
 * R3 "and X?" / "what about X?" → "X <topic>" (topic-switch continuation).
 * Anything else, or a first turn with no history, is already standalone.
 */
export function rewriteFollowUp(text: string, history: HistoryTurn[]): RewriteResult {
  const topic = extractTopic(history);
  if (!topic) return { query: text, rewritten: false };

  const attr = text.match(ATTR_FOLLOWUP_RE);
  if (attr) {
    return { query: `${topic} ${attr[3]!.toLowerCase()}`, rewritten: true };
  }

  if (PRONOUN_RE.test(text) && queryTerms(text).length < 4) {
    const entity = extractEntity(history) || topic;
    const replaced = text.replace(PERSON_RE, entity).replace(THING_RE, topic);
    return { query: replaced, rewritten: replaced !== text };
  }

  if (CONTINUATION_RE.test(text) && queryTerms(text).length < 4) {
    const stripped = text
      .replace(CONTINUATION_RE, '')
      .trim()
      .replace(/\s*[?!.,;:]+\s*$/, '');
    if (stripped) return { query: `${stripped} ${topic}`, rewritten: true };
  }

  return { query: text, rewritten: false };
}

// ---- Intent classification (rules) ----

const TOOL_PATTERNS: RegExp[] = [
  /\b(open|show)\b.*\bbrowser\b/i,
  /\bdownload\b.*\bmodel\b/i,
  /\bswitch\b.*\bmodel\b/i,
  /\bdelete\b.*\b(chat|thread|model)\b/i,
];

const EXPLICIT_SEARCH_RE =
  /\b(search|google|look\s*up|browse|check)\b.*\b(web|internet|online|google)\b/i;

/** "me" + a question word: "What is my dog's name?", "What did I tell you about …?" */
const MEMORY_RE = /\b(my|me|mine)\b/i;
const MEMORY_QUESTION_RE =
  /\b(remember|recall|remind|what|who|when|where|which)\b|\bdo you know\b/i;

export interface ClassifyInput {
  /** The user's turn as typed. */
  original: string;
  /** Standalone query from `rewriteFollowUp` (equals `original` when untouched). */
  rewritten: string;
  /**
   * Most recent earlier user turn (set for genuine follow-ups only). Read for
   * topic freshness alone — never for explicit search commands, so a prior
   * turn's "search the web" cannot route this turn's query to the provider.
   */
  topicContext?: string;
}

/**
 * chat | web_search | memory_recall | tool_action. Form patterns (tool,
 * memory, explicit search) read the current turn only; freshness also reads
 * the inherited topic, so "and silver?" after "gold rate today" still
 * searches the web.
 */
export function classifyIntent({
  original,
  rewritten,
  topicContext = '',
}: ClassifyInput): IntentKind {
  if (TOOL_PATTERNS.some((re) => re.test(original))) return 'tool_action';
  if (MEMORY_RE.test(original) && MEMORY_QUESTION_RE.test(original)) return 'memory_recall';
  const currentTurn = `${original} ${rewritten}`;
  if (EXPLICIT_SEARCH_RE.test(currentTurn)) return 'web_search';
  if (needsLiveGrounding(currentTurn)) return 'web_search';
  if (topicContext && needsLiveGrounding(topicContext)) return 'web_search';
  return 'chat';
}

/** A question-shaped turn the rules defaulted to `chat` is worth a second opinion. */
export function rulesAreUnsure(original: string, intent: IntentKind): boolean {
  if (intent !== 'chat') return false;
  return (
    /\?\s*$/.test(original) ||
    /^(who|what|when|where|why|how|which|is|are|do|does|can)\b/i.test(original)
  );
}

/**
 * Rules first; when they are unsure and an LLM classifier is provided, its
 * answer wins. The LLM is injected (a tiny on-device call in the app, a stub
 * in tests) so this module never depends on an engine.
 */
export async function classifyWithFallback(
  input: ClassifyInput,
  llmClassify?: (text: string) => Promise<IntentKind>
): Promise<{ intent: IntentKind; viaLlm: boolean }> {
  const intent = classifyIntent(input);
  if (llmClassify && rulesAreUnsure(input.original, intent)) {
    try {
      return { intent: await llmClassify(input.rewritten), viaLlm: true };
    } catch {
      return { intent, viaLlm: false };
    }
  }
  return { intent, viaLlm: false };
}
