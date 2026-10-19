import { models as executorchModels } from 'react-native-executorch';
import type { LLMModel } from 'react-native-executorch';
import { PersonaId } from '../types';

export interface CatalogModel {
  id: 'lfm2_5_1_2b' | 'gemma4_e2b' | 'phi4_mini';
  label: string;
  params: string;
  maker: string;
  license: string;
  role: string;
  recommendedRamGb: number;
  /** react-native-executorch resolves the right backend (XNNPACK/CoreML/MLX/Vulkan) per platform. */
  config: LLMModel;
  /** Personas this model is the recommended default for. */
  recommendedFor: PersonaId[];
  /**
   * A conservative, practical token budget for this app's context meter —
   * not a hard architectural limit reported by the library or an enforced
   * cutoff. These models can technically address larger nominal context
   * windows, but mobile KV-cache memory is the real constraint; treat this
   * as an advisory soft budget until real-device testing tells us better
   * numbers for each model/platform combination.
   */
  practicalContextTokens: number;
}

/**
 * Initial approved model catalog (see /docs/project-plan.md §4). One model per need
 * so the picker isn't overwhelming on day one. Weights are never bundled or
 * committed — react-native-executorch downloads and caches them on-device
 * the first time a model is loaded.
 */
export const MODEL_CATALOG: CatalogModel[] = [
  {
    id: 'lfm2_5_1_2b',
    label: 'LFM2.5 1.2B',
    params: '1.2B',
    maker: 'Liquid AI',
    license: 'Open',
    role: 'Fast default — general use and translation on any modern phone',
    recommendedRamGb: 3,
    config: executorchModels.llm.LFM2_5_1_2B.DEFAULT,
    recommendedFor: ['general', 'translate'],
    // The exported .pte reports max_context_len = 2048 (seen in ExecuTorch
    // logs on device); budgeting 4096 overflowed the KV cache.
    practicalContextTokens: 2048,
  },
  {
    id: 'gemma4_e2b',
    label: 'Gemma 4 (e2b)',
    params: '~2B effective',
    maker: 'Google',
    license: 'Gemma license',
    role: 'Balanced — writing, study and everyday use',
    recommendedRamGb: 4,
    config: executorchModels.llm.GEMMA4_E2B.DEFAULT,
    recommendedFor: ['grammar', 'health', 'study'],
    practicalContextTokens: 4096,
  },
  {
    id: 'phi4_mini',
    label: 'Phi-4-mini',
    params: '3.8B',
    maker: 'Microsoft',
    license: 'MIT',
    role: 'Reasoning depth — philosophy, code and support personas',
    recommendedRamGb: 6,
    config: executorchModels.llm.PHI4_MINI.DEFAULT,
    recommendedFor: ['philosophy', 'psychological', 'code'],
    practicalContextTokens: 4096,
  },
];

export const DEFAULT_MODEL_ID: CatalogModel['id'] = 'lfm2_5_1_2b';

export function getModelById(id: string): CatalogModel | undefined {
  return MODEL_CATALOG.find((m) => m.id === id);
}

export function getRecommendedModelForPersona(personaId: PersonaId): CatalogModel {
  return (
    MODEL_CATALOG.find((m) => m.recommendedFor.includes(personaId)) ??
    getModelById(DEFAULT_MODEL_ID)!
  );
}
