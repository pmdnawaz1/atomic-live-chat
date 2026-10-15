import type { IconName } from '../ui/Icon';

export type PersonaId =
  | 'general'
  | 'health'
  | 'psychological'
  | 'philosophy'
  | 'grammar'
  | 'study'
  | 'code'
  | 'translate';

export interface Persona {
  id: PersonaId;
  label: string;
  /** Ionicons glyph name shown wherever the persona is listed. */
  icon: IconName;
  description: string;
  systemPrompt: string;
  /** Whether this persona should lean on live web search by default. */
  prefersGrounding: boolean;
  /** Tap-to-send starter prompts shown on an empty chat for this persona. */
  suggestedPrompts: string[];
}

type ChatRole = 'user' | 'assistant';

/**
 * A single turn in a branching conversation tree. Editing a message or
 * regenerating a reply never mutates or deletes an existing node — it adds
 * a new sibling under the same parent, so every version stays reachable
 * (see docs/PHASE2_PLAN.md §1).
 */
export interface MessageNode {
  id: string;
  parentId: string | null;
  childIds: string[];
  role: ChatRole;
  content: string;
  createdAt: number;
  /** Populated when the answer was grounded with live web results. */
  citations?: SearchResult[];
  /** True when the citations came from an expired cache row (offline): the UI labels them cached. */
  citationsStale?: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  personaId: PersonaId;
  modelId: string;
  nodes: Record<string, MessageNode>;
  /** Top-level nodes (parentId === null) — normally just one, unless the very first message has been edited. */
  rootIds: string[];
  /**
   * The tip of the currently displayed path. Not necessarily a leaf: editing
   * a message "rewinds" this to that message's parent until the edited
   * version is actually sent. `null` means an empty, brand-new thread.
   */
  activeLeafId: string | null;
  createdAt: number;
  updatedAt: number;
}

/** @deprecated kept only for the v1→v2 thread migration in chatStore.ts */
export interface LegacyChatMessage {
  id: string;
  role: ChatRole | 'system';
  content: string;
  createdAt: number;
  citations?: SearchResult[];
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export type SearchProviderId = 'duckduckgo' | 'brave' | 'tavily';
