import { describe, expect, it } from '@jest/globals';
import { ChatThread, MessageNode } from '../types';
import {
  deleteBranch,
  fitPathToBudget,
  getPath,
  getSiblingIds,
  makeTitle,
  resolveDeepestLeaf,
} from './messageTree';

function node(id: string, parentId: string | null, content: string): MessageNode {
  return { id, parentId, childIds: [], role: 'user', content, createdAt: 0 };
}

function threadWith(nodes: MessageNode[], rootIds: string[], activeLeafId: string): ChatThread {
  const map: Record<string, MessageNode> = {};
  for (const n of nodes) map[n.id] = n;
  // Wire childIds from parent pointers (test helper mirrors the store).
  for (const n of nodes) {
    if (n.parentId && map[n.parentId]) map[n.parentId]!.childIds.push(n.id);
  }
  return {
    id: 't',
    title: 't',
    personaId: 'general',
    modelId: 'lfm2_5_1_2b',
    nodes: map,
    rootIds,
    activeLeafId,
    createdAt: 0,
    updatedAt: 0,
  };
}

describe('getPath', () => {
  it('returns the ordered root-to-tip path', () => {
    const t = threadWith(
      [node('a', null, 'a'), node('b', 'a', 'b'), node('c', 'b', 'c')],
      ['a'],
      'c'
    );
    expect(getPath(t, 'c').map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });

  it('returns [] for a null tip', () => {
    const t = threadWith([], [], '');
    expect(getPath(t, null)).toEqual([]);
  });
});

describe('getSiblingIds', () => {
  it('lists siblings including self, root level included', () => {
    const t = threadWith(
      [node('a', null, 'a'), node('b', null, 'b'), node('c', 'a', 'c'), node('d', 'a', 'd')],
      ['a', 'b'],
      'd'
    );
    expect(getSiblingIds(t, 'c')).toEqual(['c', 'd']);
    expect(getSiblingIds(t, 'a')).toEqual(['a', 'b']);
  });
});

describe('resolveDeepestLeaf', () => {
  it('descends through the most recent child', () => {
    const t = threadWith(
      [node('a', null, 'a'), node('b', 'a', 'b'), node('c', 'a', 'c'), node('d', 'c', 'd')],
      ['a'],
      'b'
    );
    expect(resolveDeepestLeaf(t, 'a')).toBe('d');
    expect(resolveDeepestLeaf(t, 'b')).toBe('b');
  });
});

describe('deleteBranch', () => {
  it('removes a subtree and rewinds the active leaf to the parent', () => {
    const t = threadWith(
      [node('a', null, 'a'), node('b', 'a', 'b'), node('c', 'b', 'c')],
      ['a'],
      'c'
    );
    const result = deleteBranch(t, 'b');
    expect(Object.keys(result.nodes).sort()).toEqual(['a']);
    expect(result.nodes['a']!.childIds).toEqual([]);
    expect(result.rootIds).toEqual(['a']);
    expect(result.activeLeafId).toBe('a');
  });

  it('leaves sibling branches alone', () => {
    const t = threadWith(
      [node('a', null, 'a'), node('b', 'a', 'b'), node('c', 'a', 'c')],
      ['a'],
      'c'
    );
    const result = deleteBranch(t, 'b');
    expect(Object.keys(result.nodes).sort()).toEqual(['a', 'c']);
    expect(result.activeLeafId).toBe('c');
  });
});

describe('makeTitle', () => {
  it('uses short titles as-is', () => {
    expect(makeTitle('Hello there')).toBe('Hello there');
  });

  it('takes the first line only', () => {
    expect(makeTitle('First line\nSecond line')).toBe('First line');
  });

  it('strips markdown prefixes and capitalizes first letter', () => {
    expect(makeTitle('# hello world')).toBe('Hello world');
    expect(makeTitle('> quote text')).toBe('Quote text');
    expect(makeTitle('/summarize the meeting')).toBe('Summarize the meeting');
  });

  it('cuts long titles at a word boundary with an ellipsis', () => {
    expect(makeTitle('This is a fairly long first message that keeps going past the limit')).toBe(
      'This is a fairly long first message that…'
    );
  });

  it('falls back for empty input', () => {
    expect(makeTitle('   ')).toBe('New chat');
  });
});

describe('fitPathToBudget', () => {
  const t = threadWith(
    [
      node('a', null, 'x'.repeat(100)),
      node('b', 'a', 'y'.repeat(100)),
      node('c', 'b', 'z'.repeat(100)),
    ],
    ['a'],
    'c'
  );
  const path = getPath(t, 'c');

  it('keeps everything under budget', () => {
    expect(fitPathToBudget(path, 10000).map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });

  it('trims from the old end first', () => {
    expect(fitPathToBudget(path, 220).map((n) => n.id)).toEqual(['b', 'c']);
  });

  it('always keeps the latest message, even over budget', () => {
    expect(fitPathToBudget(path, 10).map((n) => n.id)).toEqual(['c']);
  });
});
