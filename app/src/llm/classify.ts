import type { IntentKind } from '../memory/rewrite';

/**
 * One-shot intent classifier prompt. Used only when the rules in
 * `memory/rewrite.ts` are unsure (see `classifyWithFallback`) — the common
 * path never pays for an LLM call. Kept tiny on purpose: the reply must fit
 * in CLASSIFY_MAX_NEW_TOKENS so the extra latency stays small.
 */
export const CLASSIFY_SYSTEM_PROMPT = [
  'Classify the user message into exactly one label. Reply with the label only.',
  'chat: greetings, small talk, or anything answerable from general knowledge.',
  'web_search: needs current internet info (news, prices, versions, events, latest facts).',
  'memory_recall: asks about earlier conversation or stored personal facts.',
  'tool_action: an in-app command (open, show, export, delete, switch).',
].join('\n');

/** A label plus a little slack for punctuation — never a full sentence. */
export const CLASSIFY_MAX_NEW_TOKENS = 8;

const LABEL_RE = /\b(chat|web_search|memory_recall|tool_action)\b/;

/**
 * First intent label in the reply (case-insensitive). Throws when the model
 * rambles instead — the caller (`classifyWithFallback`) treats that as
 * "LLM unsure" and keeps the rules' answer.
 */
export function parseClassifyIntent(text: string): IntentKind {
  const match = LABEL_RE.exec(text.toLowerCase());
  if (!match?.[1]) throw new Error(`Unparseable classify reply: ${text.slice(0, 60)}`);
  return match[1] as IntentKind;
}
