import { beforeEach, describe, expect, it } from '@jest/globals';
import {
  addTurnTrace,
  clearTurnTraces,
  getTraceById,
  getTurnTraces,
  subscribeTurnTraces,
  updateTurnTraceWriteback,
  type TurnTrace,
} from './traceLogger';

function makeTrace(id: string, threadId = 't1'): TurnTrace {
  return {
    id,
    threadId,
    timestamp: Date.now(),
    originalQuery: 'q',
    rewrittenQuery: 'q',
    intent: 'chat',
    recalledFacts: [],
    recalledMemories: [],
    summaryUsed: false,
    webSearch: null,
    tokenBudget: {
      maxTokens: 1,
      systemTokens: 0,
      factsTokens: 0,
      summaryTokens: 0,
      memoriesTokens: 0,
      webTokens: 0,
      totalPromptTokens: 0,
      droppedSlots: [],
    },
    generation: { durationMs: 0, tokensCount: 0, tokensPerSec: 0, semanticCacheHit: false },
    writeback: { messageLogged: false, factsLearned: [], summaryRolled: false },
    error: null,
  };
}

beforeEach(() => {
  clearTurnTraces();
});

describe('subscribeTurnTraces', () => {
  it('notifies on add and on clear with fresh snapshots', () => {
    const seen: number[] = [];
    const unsubscribe = subscribeTurnTraces((traces) => seen.push(traces.length));
    addTurnTrace(makeTrace('a'));
    addTurnTrace(makeTrace('b'));
    expect(seen).toEqual([1, 2]);
    clearTurnTraces();
    expect(seen).toEqual([1, 2, 0]);
    expect(getTurnTraces()).toEqual([]);
    unsubscribe();
    addTurnTrace(makeTrace('c'));
    expect(seen).toEqual([1, 2, 0]);
  });

  it('hands each listener its own snapshot array', () => {
    let first: TurnTrace[] | undefined;
    let second: TurnTrace[] | undefined;
    const un1 = subscribeTurnTraces((t) => (first = t));
    const un2 = subscribeTurnTraces((t) => (second = t));
    addTurnTrace(makeTrace('a'));
    expect(first).not.toBe(second);
    expect(first).toEqual(second);
    un1();
    un2();
  });

  it('isolates a throwing listener from the rest', () => {
    const seen: number[] = [];
    const bad = subscribeTurnTraces(() => {
      throw new Error('listener boom');
    });
    const good = subscribeTurnTraces((t) => seen.push(t.length));
    expect(() => addTurnTrace(makeTrace('a'))).not.toThrow();
    expect(seen).toEqual([1]);
    bad();
    good();
  });
});

describe('updateTurnTraceWriteback', () => {
  it('patches the writeback section and notifies', () => {
    const seen: number[] = [];
    const un = subscribeTurnTraces((t) => seen.push(t.length));
    addTurnTrace(makeTrace('a'));
    expect(
      updateTurnTraceWriteback('a', {
        messageLogged: true,
        factsLearned: ['diet: vegetarian'],
        summaryRolled: true,
      })
    ).toBe(true);
    expect(getTraceById('a')?.writeback).toEqual({
      messageLogged: true,
      factsLearned: ['diet: vegetarian'],
      summaryRolled: true,
    });
    expect(seen).toEqual([1, 1]);
    un();
  });

  it('ignores unknown ids without notifying', () => {
    const seen: number[] = [];
    const un = subscribeTurnTraces((t) => seen.push(t.length));
    addTurnTrace(makeTrace('a'));
    expect(updateTurnTraceWriteback('evicted', { summaryRolled: true })).toBe(false);
    expect(getTraceById('a')?.writeback.summaryRolled).toBe(false);
    expect(seen).toEqual([1]);
    un();
  });
});
