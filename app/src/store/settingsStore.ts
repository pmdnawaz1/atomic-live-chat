import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { PersonaId, SearchProviderId } from '../types';
import { DEFAULT_PERSONA_ID } from '../personas';
import { DEFAULT_MODEL_ID } from '../models/catalog';
import { DEFAULT_SEARCH_PROVIDER } from '../search';
import { zustandMmkvStorage } from './storage';
import {
  deleteApiKey as deleteSecureApiKey,
  getApiKey as getSecureApiKey,
  loadAllApiKeys,
  migrateLegacyApiKeys,
  setApiKey as setSecureApiKey,
} from './apiKeys';

interface CustomModel {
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

function isAppearance(value: unknown): value is Appearance {
  return value === 'system' || value === 'light' || value === 'dark';
}

interface SettingsState {
  activePersonaId: PersonaId;
  activeModelId: string;
  searchProviderId: SearchProviderId;
  /**
   * User-supplied keys for Brave/Tavily, mirrored from the OS keychain (see
   * `store/apiKeys`). Kept in state so readers stay synchronous, but excluded
   * from persistence — the keychain is the source of truth.
   */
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
  /** Re-points a custom model's URI in place (GGUF cache→persistent migration). */
  updateCustomModelUri: (id: string, uri: string) => void;
  setActivePersona: (id: PersonaId) => void;
  setActiveModel: (id: string) => void;
  setSearchProvider: (id: SearchProviderId) => void;
  setApiKey: (provider: SearchProviderId, key: string) => void;
  clearApiKey: (provider: SearchProviderId) => void;
  markModelDownloaded: (id: string) => void;
  forgetDownloadedModel: (id: string) => void;
  setOnboarded: (value: boolean) => void;
}

export const SETTINGS_STORAGE_VERSION = 1;

type PersistedSettingsV1 = Omit<SettingsState, 'apiKeys'> & {
  apiKeys?: Partial<Record<SearchProviderId, string>>;
};

/**
 * v0 → v1: API keys moved from the MMKV blob to SecureStore. Legacy keys are
 * copied into the keychain (keychain wins on conflict), then dropped from the
 * persisted shape; every other field carries over with safe defaults so
 * upgraders never replay first-run onboarding or lose their appearance pick.
 */
export function migrateSettingsState(
  persisted: unknown,
  version: number
): PersistedSettingsV1 | unknown {
  if (version >= SETTINGS_STORAGE_VERSION) return persisted;
  const old = (persisted !== null && typeof persisted === 'object' ? persisted : {}) as Partial<
    Record<string, unknown>
  >;
  migrateLegacyApiKeys(old['apiKeys']);
  const apiKeys = loadAllApiKeys();
  const appearance = old['appearance'];
  const hasOnboarded = old['hasOnboarded'];
  const persona = old['activePersonaId'];
  const model = old['activeModelId'];
  const provider = old['searchProviderId'];
  const downloaded = old['downloadedModelIds'];
  const custom = old['customModels'];
  return {
    activePersonaId:
      typeof persona === 'string' && persona ? (persona as PersonaId) : DEFAULT_PERSONA_ID,
    activeModelId: typeof model === 'string' && model ? model : DEFAULT_MODEL_ID,
    searchProviderId:
      provider === 'duckduckgo' || provider === 'brave' || provider === 'tavily'
        ? provider
        : DEFAULT_SEARCH_PROVIDER,
    ...(Object.keys(apiKeys).length > 0 ? { apiKeys } : {}),
    downloadedModelIds: Array.isArray(downloaded)
      ? downloaded.filter((id): id is string => typeof id === 'string')
      : [],
    hasOnboarded: hasOnboarded === true,
    customModels: Array.isArray(custom) ? (custom as CustomModel[]) : [],
    appearance: isAppearance(appearance) ? appearance : 'system',
  };
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      activePersonaId: DEFAULT_PERSONA_ID,
      activeModelId: DEFAULT_MODEL_ID,
      searchProviderId: DEFAULT_SEARCH_PROVIDER,
      apiKeys: loadAllApiKeys(),
      downloadedModelIds: [],
      hasOnboarded: false,
      customModels: [],
      appearance: 'system',
      setAppearance: (value) => set({ appearance: value }),
      setActivePersona: (id) => set({ activePersonaId: id }),
      setActiveModel: (id) => set({ activeModelId: id }),
      setSearchProvider: (id) => set({ searchProviderId: id }),
      setApiKey: (provider, key) => {
        // Keychain first: a SecureStore failure throws and leaves state
        // untouched, so the UI can alert instead of showing a phantom key.
        setSecureApiKey(provider, key);
        const stored = getSecureApiKey(provider);
        set((state) => ({
          apiKeys: stored
            ? { ...state.apiKeys, [provider]: stored }
            : { ...state.apiKeys, [provider]: key.trim() },
        }));
      },
      clearApiKey: (provider) =>
        set((state) => {
          deleteSecureApiKey(provider);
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
      updateCustomModelUri: (id, uri) =>
        set((state) => ({
          customModels: state.customModels.map((m) => (m.id === id ? { ...m, uri } : m)),
        })),
    }),
    {
      name: 'settings',
      storage: createJSONStorage(() => zustandMmkvStorage),
      version: SETTINGS_STORAGE_VERSION,
      migrate: migrateSettingsState as (persisted: unknown, version: number) => PersistedSettingsV1,
      partialize: (state) => {
        // apiKeys persist in SecureStore, never in MMKV (see `store/apiKeys`).
        const { apiKeys: _omitted, ...rest } = state;
        return rest;
      },
    }
  )
);
