import { fetchWithTimeout } from './fetchWithTimeout';
import { SearchResult } from '../types';
import { SearchProvider } from './types';

const ENDPOINT = 'https://api.search.brave.com/res/v1/web/search';

interface BraveApiResponse {
  web?: {
    results?: { title: string; url: string; description?: string }[];
  };
}

/**
 * Brave Search API, called directly from the device with the user's own key
 * (Settings screen). Higher quality/more reliable than the keyless DuckDuckGo
 * scrape, at the cost of requiring a free-tier signup. We never see or proxy
 * this traffic — it goes straight from the phone to Brave.
 */
async function search(
  query: string,
  apiKey?: string,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  if (!apiKey) throw new Error('Brave Search requires an API key (set it in Settings).');

  const response = await fetchWithTimeout(`${ENDPOINT}?q=${encodeURIComponent(query)}`, {
    signal,
    headers: {
      Accept: 'application/json',
      'X-Subscription-Token': apiKey,
    },
  });

  if (!response.ok) {
    throw new Error(`Brave Search failed with status ${response.status}`);
  }

  const data = (await response.json()) as BraveApiResponse;
  return (data.web?.results ?? []).map((r) => ({
    title: r.title,
    url: r.url,
    snippet: r.description ?? '',
  }));
}

export const braveProvider: SearchProvider = {
  id: 'brave',
  label: 'Brave Search (needs your API key)',
  requiresApiKey: true,
  search,
};
