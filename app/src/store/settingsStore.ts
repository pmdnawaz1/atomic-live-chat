import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { PersonaId, SearchProviderId } from '../types';
import { DEFAULT_PERSONA_ID } from '../personas';
import { DEFAULT_MODEL_ID } from '../models/catalog';
import { DEFAULT_SEARCH_PROVIDER } from '../search';
import { zustandMmkvStorage } from './storage';

interface SettingsState {
  activePersonaId: PersonaId;
  activeModelId: string;
  searchProviderId: SearchProviderId;
  /** Optional user-supplied keys for Brave/Tavily. Stored on-device only. */
  apiKeys: Partial<Record<SearchProviderId, string>>;
  setActivePersona: (id: PersonaId) => void;
  setActiveModel: (id: string) => void;
  setSearchProvider: (id: SearchProviderId) => void;
  setApiKey: (provider: SearchProviderId, key: string) => void;
  clearApiKey: (provider: SearchProviderId) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      activePersonaId: DEFAULT_PERSONA_ID,
      activeModelId: DEFAULT_MODEL_ID,
      searchProviderId: DEFAULT_SEARCH_PROVIDER,
      apiKeys: {},
      setActivePersona: (id) => set({ activePersonaId: id }),
      setActiveModel: (id) => set({ activeModelId: id }),
      setSearchProvider: (id) => set({ searchProviderId: id }),
      setApiKey: (provider, key) =>
        set((state) => ({ apiKeys: { ...state.apiKeys, [provider]: key } })),
      clearApiKey: (provider) =>
        set((state) => {
          const next = { ...state.apiKeys };
          delete next[provider];
          return { apiKeys: next };
        }),
    }),
    {
      name: 'settings',
      storage: createJSONStorage(() => zustandMmkvStorage),
    }
  )
);
