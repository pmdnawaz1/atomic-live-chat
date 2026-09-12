import { SearchProviderId } from '../types';
import { SearchProvider } from './types';
import { duckDuckGoProvider } from './duckduckgo';
import { braveProvider } from './brave';
import { tavilyProvider } from './tavily';

export const SEARCH_PROVIDERS: Record<SearchProviderId, SearchProvider> = {
  duckduckgo: duckDuckGoProvider,
  brave: braveProvider,
  tavily: tavilyProvider,
};

export const DEFAULT_SEARCH_PROVIDER: SearchProviderId = 'duckduckgo';

export * from './types';
export { extractReadableText } from './readability';
