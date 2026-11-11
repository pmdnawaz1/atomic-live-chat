import { SearchResult } from '../types';

export interface SearchProvider {
  id: 'duckduckgo' | 'brave' | 'tavily';
  label: string;
  /** True when this provider needs a user-supplied API key to work. */
  requiresApiKey: boolean;
  search(query: string, apiKey?: string, signal?: AbortSignal): Promise<SearchResult[]>;
}
