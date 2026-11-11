import { describe, expect, it } from '@jest/globals';
import {
  CANVAS_ORIGIN_WHITELIST,
  adoptIncomingPendingContext,
  buildPageContextBlock,
  buildRankedPageBlock,
  buildSnippetContextBlock,
  buildTurnTrace,
  buildWebSearchTrace,
  canStartTurn,
  citationsWithinBudget,
  compactBlockReason,
  deleteThreadAlertButtons,
  downloadBarAnimation,
  exportFailureMessage,
  failedTurnTraceId,
  fitAttachmentToBudget,
  formatSearchError,
  formatWaitDuration,
  groundingBudgetChars,
  hasUnsavedCanvasEdits,
  hostOf,
  isResumingTurn,
  longPasteDelta,
  needsPendingContextConfirm,
  sameCallbackPresence,
  shouldGroundTurn,
  shouldOfferReader,
  shouldStickToBottom,
  sumSlotTokens,
  threadMatchesQuery,
} from './chatLogic';
import type { ChatThread } from '../types';
import type { ContextOutput } from '../memory/context';

function threadWith(title: string, contents: string[]): ChatThread {
  const nodes: ChatThread['nodes'] = {};
  contents.forEach((content, i) => {
    const id = `n${i}`;
    nodes[id] = {
      id,
      parentId: null,
      childIds: [],
      role: i % 2 === 0 ? 'user' : 'assistant',
      content,
      createdAt: i,
    };
  });
  return {
    id: 't',
    title,
    personaId: 'general',
    modelId: 'm',
    nodes,
    rootIds: Object.keys(nodes),
    activeLeafId: null,
    createdAt: 0,
    updatedAt: 0,
  };
}

describe('canStartTurn', () => {
  it('requires a ready engine and no turn in flight', () => {
    expect(canStartTurn(true, false)).toBe(true);
    expect(canStartTurn(false, false)).toBe(false);
    expect(canStartTurn(true, true)).toBe(false);
    expect(canStartTurn(false, true)).toBe(false);
  });
});

describe('longPasteDelta', () => {
  it('reports the pasted delta, not the total input length', () => {
    expect(longPasteDelta(10, 10 + 500)).toBe(500);
  });

  it('ignores typing, small edits and deletions', () => {
    expect(longPasteDelta(10, 11)).toBeNull();
    expect(longPasteDelta(500, 500)).toBeNull();
    expect(longPasteDelta(600, 100)).toBeNull();
  });

  it('requires strictly more than the threshold', () => {
    expect(longPasteDelta(0, 400)).toBeNull();
    expect(longPasteDelta(0, 401)).toBe(401);
  });
});

describe('hostOf', () => {
  it('strips a literal www. prefix only', () => {
    expect(hostOf('https://www.example.com/x')).toBe('example.com');
    expect(hostOf('https://example.com/x')).toBe('example.com');
    // Unescaped-dot bug: "www" + any char must NOT be stripped.
    expect(hostOf('https://wwwxexample.com/')).toBe('wwwxexample.com');
  });

  it('returns the input when it is not a URL', () => {
    expect(hostOf('not a url')).toBe('not a url');
  });
});

describe('threadMatchesQuery', () => {
  const thread = threadWith('Dinner plans', ['What is Thai food?', 'Try pad thai.']);

  it('matches titles and message contents', () => {
    expect(threadMatchesQuery(thread, 'dinner')).toBe(true);
    expect(threadMatchesQuery(thread, 'pad thai')).toBe(true);
    expect(threadMatchesQuery(thread, 'THAI')).toBe(true);
  });

  it('rejects non-matches and matches everything on blank query', () => {
    expect(threadMatchesQuery(thread, 'quantum')).toBe(false);
    expect(threadMatchesQuery(thread, '')).toBe(true);
    expect(threadMatchesQuery(thread, '   ')).toBe(true);
  });
});

describe('deleteThreadAlertButtons', () => {
  it('offers cancel plus a destructive delete that confirms', () => {
    let confirmed = 0;
    const [cancel, del] = deleteThreadAlertButtons(() => {
      confirmed += 1;
    });
    expect(cancel).toMatchObject({ text: 'Cancel', style: 'cancel' });
    expect(del).toMatchObject({ text: 'Delete', style: 'destructive' });
    del.onPress?.();
    expect(confirmed).toBe(1);
  });
});

describe('shouldStickToBottom', () => {
  it('sticks only near the bottom', () => {
    expect(shouldStickToBottom(0)).toBe(true);
    expect(shouldStickToBottom(240)).toBe(true);
    expect(shouldStickToBottom(241)).toBe(false);
    expect(shouldStickToBottom(1000)).toBe(false);
  });
});

describe('downloadBarAnimation', () => {
  it('loops indeterminate activity instead of settling at full', () => {
    expect(downloadBarAnimation(1, true)).toMatchObject({ targetPct: 100, loop: true });
  });

  it('settles determinate progress once, clamped to 0..100', () => {
    expect(downloadBarAnimation(0.5)).toMatchObject({ targetPct: 50, loop: false });
    expect(downloadBarAnimation(2)).toMatchObject({ targetPct: 100, loop: false });
    expect(downloadBarAnimation(-1)).toMatchObject({ targetPct: 0, loop: false });
  });
});

describe('canvas lockdown', () => {
  it('never allows open navigation', () => {
    expect(CANVAS_ORIGIN_WHITELIST).not.toContain('*');
    expect(CANVAS_ORIGIN_WHITELIST).toContain('about:blank');
  });

  it('detects unsaved edits', () => {
    expect(hasUnsavedCanvasEdits('a', 'a')).toBe(false);
    expect(hasUnsavedCanvasEdits('a', 'a ')).toBe(true);
  });
});

describe('sameCallbackPresence', () => {
  it('compares defined-ness, not closure identity', () => {
    const fn = () => undefined;
    expect(sameCallbackPresence(fn, () => undefined)).toBe(true);
    expect(sameCallbackPresence(undefined, undefined)).toBe(true);
    expect(sameCallbackPresence(fn, undefined)).toBe(false);
    expect(sameCallbackPresence(undefined, fn)).toBe(false);
  });
});

describe('failure copy', () => {
  it('reports export failures honestly', () => {
    expect(exportFailureMessage(new Error('disk full'))).toBe('disk full');
    expect(exportFailureMessage('nope')).toBe('nope');
    expect(exportFailureMessage(null)).toBe('Could not export this chat.');
  });

  it('reports search failures honestly', () => {
    expect(formatSearchError(new Error('429'))).toBe('429');
    expect(formatSearchError('down')).toBe('down');
    expect(formatSearchError(undefined)).toBe('Search failed. Please try again.');
  });
});

describe('compactBlockReason', () => {
  it('names why compact cannot run', () => {
    expect(compactBlockReason({ ready: false, sending: false, pathLength: 10 })).toBe('busy');
    expect(compactBlockReason({ ready: true, sending: true, pathLength: 10 })).toBe('busy');
    expect(compactBlockReason({ ready: true, sending: false, pathLength: 2 })).toBe('too-short');
    expect(compactBlockReason({ ready: true, sending: false, pathLength: 4 })).toBeNull();
  });
});

describe('pending context', () => {
  it('requires confirmation only when something is staged', () => {
    expect(needsPendingContextConfirm(null)).toBe(false);
    expect(needsPendingContextConfirm({ label: 'a', block: 'b' })).toBe(true);
  });

  it('lets a fresh send-to-chat win, keeps staged otherwise', () => {
    const staged = { label: 's', block: 's' };
    const incoming = { label: 'n', block: 'n' };
    expect(adoptIncomingPendingContext(staged, incoming)).toBe(incoming);
    expect(adoptIncomingPendingContext(staged, null)).toBe(staged);
    expect(adoptIncomingPendingContext(null, null)).toBeNull();
  });

  it('builds page and snippet fallback blocks', () => {
    const result = { title: 'T', url: 'https://t.example', snippet: 'snip' };
    expect(buildPageContextBlock(result, 'body')).toEqual({
      label: 'T',
      block: 'Saved page for context — T (https://t.example):\nbody',
    });
    expect(buildSnippetContextBlock(result)).toEqual({
      label: 'T',
      block: 'Saved reference — T (https://t.example): snip',
    });
  });
});

describe('isResumingTurn', () => {
  it('is true only while a resume waits on the engine', () => {
    const base = { autoSend: 'hi', targetNodeId: 'n', isReady: false, error: null };
    expect(isResumingTurn(base)).toBe(true);
    expect(isResumingTurn({ ...base, isReady: true })).toBe(false);
    expect(isResumingTurn({ ...base, error: new Error('x') })).toBe(false);
    expect(isResumingTurn({ ...base, autoSend: undefined, targetNodeId: undefined })).toBe(false);
  });
});

describe('failedTurnTraceId', () => {
  it('builds a stable synthetic trace id', () => {
    expect(failedTurnTraceId('t1', 123)).toBe('failed-t1-123');
  });
});

describe('buildTurnTrace', () => {
  it('builds a complete trace with measured generation stats', () => {
    const trace = buildTurnTrace({
      id: 'n1',
      threadId: 't1',
      timestamp: 1000,
      durationMs: 2000,
      originalQuery: 'q',
      rewrittenQuery: 'rq',
      intent: 'chat',
      recalledFacts: ['f'],
      recalledMemories: ['m'],
      summaryUsed: true,
      webSearch: null,
      room: 4096,
      systemTokens: 2,
      ctx: {
        systemPrompt: 'sys',
        pinnedFacts: ['a', 'b'],
        recentTurns: [],
        summary: 'sum',
        memories: ['m1'],
        webBlock: 'web!',
        totalTokens: 42,
        dropped: ['web'],
      },
      finalText: 'abcd',
      semanticCacheHit: true,
    });
    expect(trace).toMatchObject({
      id: 'n1',
      threadId: 't1',
      intent: 'chat',
      error: null,
      generation: { durationMs: 2000, tokensCount: 1, semanticCacheHit: true },
    });
    expect(trace.generation.tokensPerSec).toBeCloseTo(0.5);
    expect(trace.tokenBudget).toMatchObject({
      maxTokens: 4096,
      totalPromptTokens: 42,
      droppedSlots: ['web'],
    });
  });

  it('measures slot tokens from content, not count*constant guesses', () => {
    const base = {
      id: 'n1',
      threadId: 't1',
      timestamp: 1000,
      durationMs: 2000,
      originalQuery: 'q',
      rewrittenQuery: 'rq',
      intent: 'chat',
      recalledFacts: [],
      recalledMemories: [],
      summaryUsed: false,
      webSearch: null,
      room: 4096,
      systemTokens: 2,
      finalText: 'abcd',
      semanticCacheHit: false,
    };
    const ctx: ContextOutput = {
      systemPrompt: 'sys',
      pinnedFacts: ['a', 'b'],
      recentTurns: [],
      summary: undefined,
      memories: ['m1'],
      webBlock: undefined,
      totalTokens: 42,
      dropped: [],
    };
    const short = buildTurnTrace({ ...base, ctx });
    expect(short.tokenBudget.factsTokens).toBe(0.5);
    expect(short.tokenBudget.memoriesTokens).toBe(0.5);
    const long = buildTurnTrace({
      ...base,
      ctx: { ...ctx, pinnedFacts: ['x'.repeat(400)], memories: ['y'.repeat(800)] },
    });
    expect(long.tokenBudget.factsTokens).toBe(100);
    expect(long.tokenBudget.memoriesTokens).toBe(200);
  });
});

describe('sumSlotTokens', () => {
  it('sums line chars at the trace rate and tolerates missing slots', () => {
    expect(sumSlotTokens(['abcd', 'ef'])).toBe(1.5);
    expect(sumSlotTokens([])).toBe(0);
    expect(sumSlotTokens(undefined)).toBe(0);
  });
});

describe('shouldOfferReader', () => {
  it('offers the reader for long messages only', () => {
    expect(shouldOfferReader('short')).toBe(false);
    expect(shouldOfferReader('x'.repeat(1500))).toBe(false);
    expect(shouldOfferReader('x'.repeat(1501))).toBe(true);
  });

  it('ignores surrounding whitespace', () => {
    expect(shouldOfferReader('   ')).toBe(false);
    expect(shouldOfferReader(`  ${'y'.repeat(1501)}  `)).toBe(true);
  });
});

describe('shouldGroundTurn', () => {
  it('grounds only when the toggle arms it', () => {
    expect(shouldGroundTurn(true, 'web_search')).toBe(true);
    expect(shouldGroundTurn(false, 'web_search')).toBe(false);
  });

  it('skips search for non-search intents even when armed', () => {
    for (const intent of ['chat', 'memory_recall', 'tool_action'] as const) {
      expect(shouldGroundTurn(true, intent)).toBe(false);
    }
  });

  it('never searches from intent alone while disarmed', () => {
    for (const intent of ['chat', 'web_search', 'memory_recall', 'tool_action'] as const) {
      expect(shouldGroundTurn(false, intent)).toBe(false);
    }
  });

  it('forces search regardless of intent on explicit override', () => {
    for (const intent of ['chat', 'web_search', 'memory_recall', 'tool_action'] as const) {
      expect(shouldGroundTurn(true, intent, true)).toBe(true);
    }
    expect(shouldGroundTurn(false, 'chat', true)).toBe(false);
  });
});

describe('groundingBudgetChars', () => {
  it('sheds the web slot when room is tight instead of forcing a floor', () => {
    expect(groundingBudgetChars(512)).toBe(500);
    expect(groundingBudgetChars(4096)).toBe(4000);
  });
});

describe('citationsWithinBudget', () => {
  const citations = [{ title: 'T', url: 'https://t.example', snippet: 'snip' }];

  it('keeps citations when the web slot survived', () => {
    expect(citationsWithinBudget(citations, '[1] T\nsnip')).toEqual(citations);
  });

  it('drops citations when the budget dropped the web slot', () => {
    expect(citationsWithinBudget(citations, undefined)).toBeUndefined();
  });
});

describe('fitAttachmentToBudget', () => {
  it('keeps small attachments untouched', () => {
    expect(fitAttachmentToBudget('short note', 100, 1000)).toBe('short note');
    expect(fitAttachmentToBudget(undefined, 100, 1000)).toBeUndefined();
  });

  it('trims large attachments to the spare tokens', () => {
    const big = `file contents:\n${'lorem ipsum dolor sit amet '.repeat(200)}`;
    const fitted = fitAttachmentToBudget(big, 900, 1000)!;
    expect(fitted.length).toBeLessThan(big.length);
    expect(fitted.endsWith('…')).toBe(true);
    expect(fitAttachmentToBudget(big, 1000, 1000)).toBeUndefined();
  });
});

describe('buildWebSearchTrace', () => {
  it('measures latency and threads flags through', () => {
    expect(
      buildWebSearchTrace({
        provider: 'duckduckgo',
        query: 'gold price',
        resultsCount: 3,
        stale: false,
        snippetOnly: true,
        startedAt: 1000,
        endedAt: 1500,
        error: undefined,
      })
    ).toEqual({
      provider: 'duckduckgo',
      query: 'gold price',
      resultsCount: 3,
      stale: false,
      snippetOnly: true,
      latencyMs: 500,
      error: undefined,
    });
  });
});

describe('buildRankedPageBlock', () => {
  it('ranks the answer passage above the nav-heavy head', () => {
    const page = [
      'Welcome to our website, browse the sections and find stories updated for today.',
      'The Eiffel Tower is 330 metres tall and was completed in 1889 for the fair in Paris.',
    ].join('\n');
    const block = buildRankedPageBlock(
      { title: 'T', url: 'https://t.example', snippet: 'snip' },
      page,
      'How tall is the Eiffel Tower?',
      2000
    );
    expect(block.block).toContain('330 metres');
    expect(block.block).not.toContain('Welcome to our website');
  });
});

describe('formatWaitDuration', () => {
  it('shows seconds for waits under a minute', () => {
    expect(formatWaitDuration(0)).toEqual('0s');
    expect(formatWaitDuration(12345)).toEqual('12s');
    expect(formatWaitDuration(59999)).toEqual('59s');
  });
  it('shows minutes and seconds from a minute up', () => {
    expect(formatWaitDuration(60000)).toEqual('1m 0s');
    expect(formatWaitDuration(61234)).toEqual('1m 1s');
    expect(formatWaitDuration(3661234)).toEqual('61m 1s');
  });
});
