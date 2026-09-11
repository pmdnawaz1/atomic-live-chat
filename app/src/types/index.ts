export type PersonaId =
  | 'general'
  | 'health'
  | 'psychological'
  | 'philosophy'
  | 'grammar';

export interface Persona {
  id: PersonaId;
  label: string;
  emoji: string;
  description: string;
  systemPrompt: string;
  /** Whether this persona should lean on live web search by default. */
  prefersGrounding: boolean;
  /** Tap-to-send starter prompts shown on an empty chat for this persona. */
  suggestedPrompts: string[];
}

export interface ModelCatalogEntry {
  id: string;
  label: string;
  params: string;
  maker: string;
  license: string;
  role: string;
  /** Hugging Face repo the weights are pulled from at download time. */
  hfRepo: string;
  /** Quantized file name inside the repo. */
  fileName: string;
  /** Approximate download size in bytes, for UI + storage checks. */
  approxSizeBytes: number;
  /** sha256 of the quantized file, checked after download. */
  sha256?: string;
  recommendedRamGb: number;
}

export interface DownloadedModel {
  id: string;
  localPath: string;
  downloadedAt: number;
  sizeBytes: number;
}

export type ChatRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  /** Populated when the answer was grounded with live web results. */
  citations?: SearchResult[];
}

export interface ChatThread {
  id: string;
  title: string;
  personaId: PersonaId;
  modelId: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export type SearchProviderId = 'duckduckgo' | 'brave' | 'tavily';
