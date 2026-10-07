import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { PersonaId, SearchProviderId } from '../types';
import { DEFAULT_PERSONA_ID } from '../personas';
import { DEFAULT_MODEL_ID } from '../models/catalog';
import { DEFAULT_SEARCH_PROVIDER } from '../search';
import { zustandMmkvStorage } from './storage';

export interface CustomModel {
  /** `custom:<unique>` — see `llm/llamaEngine`. */
  id: string;
  label: string;
  /** Local file URI of the `.gguf` weights. */
  uri: string;
  addedAt: number;
}

function newCustomId(): string {
  return `custom:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export type Appearance = 'system' | 'light' | 'dark';

interface SettingsState {
  activePersonaId: PersonaId;
  activeModelId: string;
  searchProviderId: SearchProviderId;
  /** Optional user-supplied keys for Brave/Tavily. Stored on-device only. */
  apiKeys: Partial<Record<SearchProviderId, string>>;
  /** Model ids whose weights have been seen ready on this device. */
  downloadedModelIds: string[];
  /** First-run onboarding completed. Absent (older installs) counts as false. */
  hasOnboarded: boolean;
  /** User-registered GGUF files for the llama.rn fallback engine. */
  customModels: CustomModel[];
  /** Light/dark override; 'system' follows the phone. Device-only (not synced). */
  appearance: Appearance;
  setAppearance: (value: Appearance) => void;
  addCustomModel: (model: Omit<CustomModel, 'id' | 'addedAt'>) => string;
  removeCustomModel: (id: string) => void;
  setActivePersona: (id: PersonaId) => void;
  setActiveModel: (id: string) => void;
  setSearchProvider: (id: SearchProviderId) => void;
  setApiKey: (provider: SearchProviderId, key: string) => void;
  clearApiKey: (provider: SearchProviderId) => void;
  markModelDownloaded: (id: string) => void;
  forgetDownloadedModel: (id: string) => void;
  setOnboarded: (value: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      activePersonaId: DEFAULT_PERSONA_ID,
      activeModelId: DEFAULT_MODEL_ID,
      searchProviderId: DEFAULT_SEARCH_PROVIDER,
      apiKeys: {},
      downloadedModelIds: [],
      hasOnboarded: false,
      customModels: [],
      appearance: 'system',
      setAppearance: (value) => set({ appearance: value }),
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
      markModelDownloaded: (id) =>
        set((state) =>
          state.downloadedModelIds.includes(id)
            ? state
            : { downloadedModelIds: [...state.downloadedModelIds, id] }
        ),
      forgetDownloadedModel: (id) =>
        set((state) => ({ downloadedModelIds: state.downloadedModelIds.filter((m) => m !== id) })),
      setOnboarded: (value) => set({ hasOnboarded: value }),
      addCustomModel: (model) => {
        const full: CustomModel = { ...model, id: newCustomId(), addedAt: Date.now() };
        set((state) => ({ customModels: [...state.customModels, full] }));
        return full.id;
      },
      removeCustomModel: (id) =>
        set((state) => ({ customModels: state.customModels.filter((m) => m.id !== id) })),
    }),
    {
      name: 'settings',
      storage: createJSONStorage(() => zustandMmkvStorage),
    }
  )
);
