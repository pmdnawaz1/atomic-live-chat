import { describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native-executorch', () => ({
  models: {
    llm: {
      LFM2_5_1_2B: { DEFAULT: { mock: 'lfm' } },
      GEMMA4_E2B: { DEFAULT: { mock: 'gemma' } },
      PHI4_MINI: { DEFAULT: { mock: 'phi' } },
    },
  },
}));

import { buildSeed, seedBudgetChars } from './seed';
import { getModelById } from '../models/catalog';
import { CHARS_PER_TOKEN, REPLY_RESERVE_TOKENS } from './generation';
import type { ChatThread } from '../types';

const threadWith = (modelId: string): ChatThread => ({ modelId }) as unknown as ChatThread;

describe('seedBudgetChars', () => {
  it('uses the same budgeting constants as the engine', () => {
    for (const id of ['lfm2_5_1_2b', 'gemma4_e2b', 'phi4_mini']) {
      const model = getModelById(id)!;
      expect(seedBudgetChars(threadWith(id))).toBe(
        Math.max(
          1024,
          Math.floor((model.practicalContextTokens - REPLY_RESERVE_TOKENS) * CHARS_PER_TOKEN)
        )
      );
    }
  });

  it('falls back to the default model budget for unknown ids', () => {
    expect(seedBudgetChars(threadWith('nope'))).toBe(seedBudgetChars(threadWith('lfm2_5_1_2b')));
  });

  it('never drops below the 1024-char floor', () => {
    expect(seedBudgetChars(threadWith('lfm2_5_1_2b'))).toBeGreaterThanOrEqual(1024);
  });
});

it('restores bounded attachment context without changing the stored question', () => {
  const node = {
    role: 'user',
    content: 'why?',
    parentId: null,
    attachment: { block: 'report'.repeat(10000) },
  };
  const thread = { nodes: { a: node } } as unknown as ChatThread;
  const content = buildSeed(thread, 'a')[0]!.content;
  expect(content).toMatch(/^report.*why\?$/s);
  expect(content.length).toBeLessThanOrEqual(seedBudgetChars(thread));
  expect(node.content).toBe('why?');
});
