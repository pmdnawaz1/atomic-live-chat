import { fetchWithTimeout } from './fetchWithTimeout';
import { SearchResult } from '../types';
import { SearchProvider } from './types';

const ENDPOINT = 'https://api.tavily.com/search';

interface TavilyApiResponse {
  results?: { title: string; url: string; content?: string }[];
}

/**
 * Tavily Search API — purpose-built for LLM/RAG use, called directly from
 * the device with the user's own key. Same privacy shape as Brave: device to
 * provider, nothing routed through our backend.
 */
async function search(
  query: string,
  apiKey?: string,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  if (!apiKey) throw new Error('Tavily requires an API key (set it in Settings).');

  const response = await fetchWithTimeout(ENDPOINT, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey, query, max_results: 8 }),
  });

  if (!response.ok) {
    throw new Error(`Tavily search failed with status ${response.status}`);
  }

  const data = (await response.json()) as TavilyApiResponse;
  return (data.results ?? []).map((r) => ({
    title: r.title,
    url: r.url,
    snippet: r.content ?? '',
  }));
}

export const tavilyProvider: SearchProvider = {
  id: 'tavily',
  label: 'Tavily (needs your API key)',
  requiresApiKey: true,
  search,
};
