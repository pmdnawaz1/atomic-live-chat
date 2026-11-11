import { describe, expect, it } from '@jest/globals';
import { isModelLoaded, markModelLoaded, markModelUnloaded } from './loadedModels';

describe('loaded-model registry', () => {
  it('reports loaded between mark and unmark', () => {
    expect(isModelLoaded('lfm2_5_1_2b')).toBe(false);
    markModelLoaded('lfm2_5_1_2b');
    expect(isModelLoaded('lfm2_5_1_2b')).toBe(true);
    markModelUnloaded('lfm2_5_1_2b');
    expect(isModelLoaded('lfm2_5_1_2b')).toBe(false);
  });

  it('is refcounted across overlapping sessions of one model', () => {
    markModelLoaded('phi4_mini');
    markModelLoaded('phi4_mini');
    markModelUnloaded('phi4_mini');
    expect(isModelLoaded('phi4_mini')).toBe(true);
    markModelUnloaded('phi4_mini');
    expect(isModelLoaded('phi4_mini')).toBe(false);
  });

  it('tolerates an unmatched unload without going negative', () => {
    markModelUnloaded('gemma4_e2b');
    expect(isModelLoaded('gemma4_e2b')).toBe(false);
    markModelLoaded('gemma4_e2b');
    markModelUnloaded('gemma4_e2b');
    markModelUnloaded('gemma4_e2b');
    expect(isModelLoaded('gemma4_e2b')).toBe(false);
  });

  it('tracks models independently', () => {
    markModelLoaded('lfm2_5_1_2b');
    expect(isModelLoaded('gemma4_e2b')).toBe(false);
    markModelUnloaded('lfm2_5_1_2b');
  });
});
