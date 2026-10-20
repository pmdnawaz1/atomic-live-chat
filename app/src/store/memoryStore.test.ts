import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockMmkv = new Map<string, string>();

jest.mock('./storage', () => ({
  zustandMmkvStorage: {
    getItem: jest.fn((name: string): string | null => mockMmkv.get(name) ?? null),
    setItem: jest.fn((name: string, value: string): void => void mockMmkv.set(name, value)),
    removeItem: jest.fn((name: string): void => void mockMmkv.delete(name)),
  },
}));

function loadStore() {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('./memoryStore') as typeof import('./memoryStore');
}

beforeEach(() => {
  mockMmkv.clear();
});

describe('memoryStore.updateNote', () => {
  it('replaces a note in place, trimmed and capped', () => {
    const { useMemoryStore } = loadStore();
    useMemoryStore.getState().addNote('first');
    useMemoryStore.getState().addNote('second');
    useMemoryStore.getState().updateNote(0, '  edited first  ');
    expect(useMemoryStore.getState().pinnedNotes).toEqual(['edited first', 'second']);
    useMemoryStore.getState().updateNote(1, 'x'.repeat(600));
    expect(useMemoryStore.getState().pinnedNotes[1]).toHaveLength(500);
  });

  it('ignores out-of-range indexes and empty text', () => {
    const { useMemoryStore } = loadStore();
    useMemoryStore.getState().addNote('only');
    const before = useMemoryStore.getState().pinnedNotes;
    useMemoryStore.getState().updateNote(-1, 'nope');
    useMemoryStore.getState().updateNote(7, 'nope');
    useMemoryStore.getState().updateNote(0, '   ');
    expect(useMemoryStore.getState().pinnedNotes).toBe(before);
    expect(useMemoryStore.getState().pinnedNotes).toEqual(['only']);
  });

  it('is a no-op state update when the text is unchanged', () => {
    const { useMemoryStore } = loadStore();
    useMemoryStore.getState().addNote('same');
    const before = useMemoryStore.getState().pinnedNotes;
    useMemoryStore.getState().updateNote(0, 'same');
    expect(useMemoryStore.getState().pinnedNotes).toBe(before);
  });
});
