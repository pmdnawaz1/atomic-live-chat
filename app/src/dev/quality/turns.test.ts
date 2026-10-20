import { describe, expect, it } from '@jest/globals';
import { extractThreadTurns, extractTurns } from './turns';
import type { ChatThread } from '../../types';

function thread(): ChatThread {
  const nodes: ChatThread['nodes'] = {
    u1: {
      id: 'u1',
      parentId: null,
      childIds: ['a1', 'a2'],
      role: 'user',
      content: "What's the weather like today?",
      createdAt: 1,
    },
    a1: {
      id: 'a1',
      parentId: 'u1',
      childIds: [],
      role: 'assistant',
      content: 'It is 32 °C and sunny in Hyderabad [1].',
      createdAt: 2,
      citations: [{ title: 'Hyderabad weather', url: 'https://x.test', snippet: '32 °C sunny' }],
    },
    a2: {
      id: 'a2',
      parentId: 'u1',
      childIds: [],
      role: 'assistant',
      content: 'The search results provide information about weather forecasts.',
      createdAt: 3,
    },
  };
  return {
    id: 't1',
    title: 'Weather',
    personaId: 'general',
    modelId: 'lfm',
    nodes,
    rootIds: ['u1'],
    activeLeafId: 'a1',
    createdAt: 1,
    updatedAt: 3,
  };
}

describe('extractThreadTurns', () => {
  it('pairs every assistant reply with its question', () => {
    const turns = extractThreadTurns(thread());
    expect(turns).toHaveLength(2);
    expect(turns[0]?.question).toBe("What's the weather like today?");
    expect(turns[0]?.reply).toContain('32 °C');
    expect(turns[0]?.citations).toHaveLength(1);
  });

  it('marks the branch the user saw as active and the rest as alternates', () => {
    const turns = extractThreadTurns(thread());
    expect(turns.find((t) => t.reply.includes('32 °C'))?.branch).toBe('active');
    expect(turns.find((t) => t.reply.includes('search results'))?.branch).toBe('alternate');
  });

  it('numbers the turns in order', () => {
    const turns = extractThreadTurns(thread());
    expect(turns.map((t) => t.index)).toEqual([1, 2]);
  });
});

describe('extractTurns', () => {
  it('walks every thread', () => {
    expect(extractTurns([thread(), thread()])).toHaveLength(4);
  });
});
