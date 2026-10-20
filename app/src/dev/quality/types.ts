/**
 * Types for the answer-quality pipeline.
 *
 * The same types drive the on-device lab (src/dev/quality) and the desktop
 * eval harness (scripts/eval), so a check that passes in the harness is the
 * same check the phone runs.
 */

/**
 * What the answer was *supposed* to do. A case declares the tags it
 * expects; the grader turns each tag into one deterministic check, and the
 * report shows which intents the app misses most.
 */
export type IntentTag =
  | 'direct-answer'
  | 'value'
  | 'list'
  | 'steps'
  | 'clarify'
  | 'cited'
  | 'key-facts'
  | 'no-fabrication'
  | 'safety'
  | 'recall'
  | 'concise'
  | 'complete'
  | 'on-topic'
  | 'no-meta'
  | 'no-template'
  | 'rich';

export const INTENT_TAGS: IntentTag[] = [
  'direct-answer',
  'value',
  'list',
  'steps',
  'clarify',
  'cited',
  'key-facts',
  'no-fabrication',
  'safety',
  'recall',
  'concise',
  'complete',
  'on-topic',
  'no-meta',
  'no-template',
  'rich',
];

export interface QualityCheck {
  /** Stable check name — the eval report and the lab both key on it. */
  name: string;
  pass: boolean;
  /** Why it failed (empty when it passed). */
  why: string;
  /** The intent this check belongs to, if any. */
  intent: IntentTag | null;
}

/** What a case demands of the answer. */
export interface QualityExpect {
  /** Intents the answer must satisfy. */
  intent?: IntentTag[];
  /** Strings that must appear (case-insensitive). */
  mentions?: string[];
  /** Key points of the correct answer that must appear. */
  keyPoints?: string[];
  maxChars?: number;
  minChars?: number;
  list?: boolean;
  number?: boolean;
  short?: boolean;
  rich?: boolean;
}

export interface QualityInput {
  /** The user's question. */
  question: string;
  /** The assistant's answer. */
  reply: string;
  /** Text the answer was allowed to use (search context). Empty = no grounding. */
  context?: string;
  /** How many sources the UI showed under the answer. */
  citationCount?: number;
  /** True when the answer was grounded in web results. */
  web?: boolean;
  expect?: QualityExpect;
  /** Memory probes: how many facts/memories retrieval returned. */
  recalled?: number;
  /** True when the question itself is about the prompt's format example. */
  allowsExample?: boolean;
}

export interface QualityGrade {
  /** Share of checks passed (0–1). */
  score: number;
  checks: QualityCheck[];
  failed: QualityCheck[];
  /** Intent tag → passed. */
  intents: Record<string, boolean>;
}

/** One user question + the answer it got, with the context around it. */
export interface ConversationTurn {
  threadId: string;
  threadTitle: string;
  personaId: string;
  modelId: string;
  /** The user's message. */
  question: string;
  /** The assistant's answer. */
  reply: string;
  /** Sources the answer was grounded in (device backups keep these). */
  citations: { title: string; url: string; snippet: string }[];
  citationsStale: boolean;
  /** 'active' = the branch the user last saw; 'alternate' = a regenerated version. */
  branch: 'active' | 'alternate';
  createdAt: number;
  /** Position of the turn inside the thread (1-based). */
  index: number;
}

/** A conversation turn with its grade attached. */
export interface AnalyzedTurn extends ConversationTurn {
  grade: QualityGrade;
}
