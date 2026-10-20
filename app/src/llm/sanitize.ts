/**
 * Small on-device models sometimes echo their chat-template control tokens
 * (e.g. LFM/ChatML `<|im_start|>assistant`, `<|im_end|>`, Gemma
 * `<start_of_turn>model`) into the visible reply. Strip them, plus a leading
 * role header the template left behind.
 */
import { hasEvidence } from '../search/passages';

const CONTROL_TOKEN = /<\|[a-z_]+\|>|<\/?(start_of_turn|end_of_turn|bos|eos|s)>/gi;
const LEADING_ROLE = /^\s*(assistant|model)\s*\n/i;
const MEMORY_DIRECTIVE_RE =
  /\[(?:MEMORY_UPDATE|MEMORY_DELETE|extract_user_fact|delete_invalid_fact):\s*[^\]]+\]|core_memory_(?:append|delete)\s*\([^)]+\)/gi;

export function sanitizeModelText(text: string): string {
  if (!text) return text;
  const stripped = text.replace(CONTROL_TOKEN, '').replace(MEMORY_DIRECTIVE_RE, '');
  return stripped.replace(LEADING_ROLE, '').replace(/^\s+/, '');
}

/** "Sure! " / "Certainly, " style openers small models add despite instructions. */
const FILLER_OPENER =
  /^(sure|certainly|of course|absolutely|great question|good question)\s*[!,.]\s*/i;

/** "Hello! …" in front of a real answer (kept when the whole reply is a greeting). */
const GREETING_OPENER = /^(hello|hi|hey)( there)?\s*[!,.]\s*/i;

/**
 * Filler lines a small model appends: "Source references: [1], [2]",
 * "[Your response is concise and focused…]", "(Sources: …)". A whole line in
 * square brackets is never content — a markdown link has "(" after "]".
 */
const FOOTER_LINE =
  /^\s*(\[[^\]]{3,}\]|\((sources?|references?|note)[^)]*\)|(sources?|references?|source references|source numbers?|citations?)\s*:.*)\s*$/i;

/**
 * Sentences that only talk about the search ("…highlighted across multiple
 * sources", "Here's a quick breakdown from the results:", "You can find more
 * details on the official website"). They carry no facts, so they're dropped
 * from prose lines; list items are left alone.
 */
const META_SENTENCE =
  /\b(across|from|in|by|on) (the )?(multiple|several|various|different|these|those|the) (search )?(sources|results|outlets|websites|sites)\b|\bcomes? from the (search )?results\b|^here'?s (a|the) (quick |concise |short )?(breakdown|summary|overview)( from the (search )?results)?\s*:?$|^here'?s what (the )?(search |web )?(sources|results) (indicate|say|show|suggest)\b|^the (search |web )?(results|sources) (provide|contain|show|indicate|give|mention|list|highlight|offer|are|is)\b|^here (are|is) (the|a|some) (key )?(points|findings|details|highlights|takeaways)\b|^each (source|result) (gives|provides|contains|mentions|lists|offers)\b|^these (search |web )?(results|sources)\b|^this (information|info|data|the \w+) comes from\b|\byou can find more (details|info|information)\b|\b(check|visit) (the )?(official|their) (website|site)\b/i;

function dropMetaSentences(line: string): string {
  // A bullet needs a space after the marker: "**Bold** text" is not a list
  // item (and a narration line in bold must still be cleaned).
  if (/^\s*(?:([-*•]|\d+[.)])\s+|#|\|)/.test(line) || !line.trim()) return line;
  const sentences = line.match(/[^.!?]+[.!?]+\s*|[^.!?]+$/g) ?? [line];
  // A meta-flavoured sentence that carries a value ("The search results show
  // 32 °C") is an answer, not scaffolding — but a bare year is not.
  const kept = sentences.filter((s) => !(META_SENTENCE.test(s) && !hasEvidence(s)));
  return kept.length === sentences.length ? line : kept.join('').trim();
}

/**
 * Everything shown to the user goes through this: template tokens out, then
 * the deterministic cleanups the eval harness (app/scripts/eval) showed
 * prompting alone can't guarantee on a 1–4B model.
 */
export function cleanAssistantReply(text: string): string {
  let out = sanitizeModelText(text);
  if (!out) return out;
  const opener = out.match(FILLER_OPENER) ?? (out.length > 120 ? out.match(GREETING_OPENER) : null);
  if (opener && out.length > opener[0].length) {
    out = out.slice(opener[0].length);
    out = out.charAt(0).toUpperCase() + out.slice(1);
  }
  const original = out;
  const body = out
    .split('\n')
    .filter((line) => !FOOTER_LINE.test(line))
    .map(dropMetaSentences)
    .join('\n')
    .replace(/^\s+/, '')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
  // An answer made only of meta sentences still beats an empty bubble.
  return body.trim() ? body : original.trimEnd();
}
