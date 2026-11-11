import { describe, expect, it } from '@jest/globals';
import { buildContext, slotBudgets } from './context';
import { estimateTokens } from './tokens';

const turn = (content: string, role = 'user') => ({ role, content });
const big = (tokens: number) => 'x'.repeat(tokens * 4);

describe('slotBudgets', () => {
  it('scales slots to the context window and reserves the reply', () => {
    expect(slotBudgets(4096)).toMatchObject({ recent: 1000, web: 1000, cap: 3496 });
    expect(slotBudgets(2048)).toMatchObject({ recent: 500, web: 500, cap: 1448 });
  });
});

describe('buildContext', () => {
  it('keeps a small context whole', () => {
    const out = buildContext({
      contextTokens: 4096,
      systemPrompt: 'Be helpful.',
      pinnedFacts: ['likes tea'],
      recentTurns: [turn('hi'), turn('hello!', 'assistant')],
      summary: 'greetings',
      memories: ['user likes tea'],
      webBlock: 'no news',
    });
    expect(out.dropped).toEqual([]);
    expect(out.recentTurns).toHaveLength(2);
    expect(out.totalTokens).toBeLessThanOrEqual(3496);
  });

  it('sheds in drop order: recent, summary, web, then memories', () => {
    const mk = (overrides = {}) =>
      buildContext({
        contextTokens: 4096,
        systemPrompt: 'sys',
        pinnedFacts: [],
        recentTurns: [turn(big(900)), turn(big(900)), turn('latest')],
        summary: big(400),
        memories: [big(300), big(300)],
        webBlock: big(1000),
        ...overrides,
      });
    const out = mk();
    // Total demand ~3800+ tokens over a 3496 cap: recent trimmed first.
    expect(out.dropped[0]).toBe('recent');
    expect(out.recentTurns[out.recentTurns.length - 1]!.content).toBe('latest');
    expect(out.totalTokens).toBeLessThanOrEqual(3496);

    // Force deeper: huge web + memories with almost no recent history.
    const deep = mk({
      recentTurns: [turn('latest')],
      summary: big(400),
      memories: Array.from({ length: 12 }, () => big(300)),
    });
    expect(deep.dropped).toContain('summary');
    expect(deep.dropped).toContain('web');
    expect(deep.dropped.indexOf('web')).toBeLessThan(deep.dropped.indexOf('memories'));
    expect(deep.totalTokens).toBeLessThanOrEqual(3496);
  });

  it('drops lowest-ranked memories first', () => {
    const out = buildContext({
      contextTokens: 2048,
      systemPrompt: 'sys',
      pinnedFacts: [],
      recentTurns: [turn('latest')],
      memories: [big(1000), big(1000), big(1000), big(1000)],
    });
    expect(out.memories).toHaveLength(1);
    expect(out.memories[0]).toBe(big(1000)); // best-ranked survives
  });

  it('never drops the system prompt; truncates pinned facts instead', () => {
    const out = buildContext({
      contextTokens: 2048,
      systemPrompt: 'sys',
      pinnedFacts: [big(500), big(500), big(500)],
      recentTurns: [turn('latest')],
      memories: [],
    });
    expect(out.systemPrompt).toBe('sys');
    expect(out.pinnedFacts.length).toBeLessThan(3);
    expect(out.totalTokens).toBeLessThanOrEqual(1448);
  });

  it('caps pinned facts to system slot up front to preserve web and memory slots', () => {
    const out = buildContext({
      contextTokens: 4096,
      systemPrompt: 'Be helpful.',
      pinnedFacts: [big(300), big(300), big(300)], // total 900 tokens > factsCap (~497)
      recentTurns: [turn('hello')],
      webBlock: 'web search content',
      memories: ['remember tea'],
    });
    expect(out.pinnedFacts.length).toBeLessThan(3);
    expect(out.webBlock).toBe('web search content');
    expect(out.memories).toEqual(['remember tea']);
  });

  it('estimates total tokens honestly', () => {
    const out = buildContext({
      contextTokens: 4096,
      systemPrompt: 'abcd',
      pinnedFacts: [],
      recentTurns: [turn('efgh')],
      memories: [],
    });
    const expected = estimateTokens('abcd') + estimateTokens('efgh') + 2;
    expect(out.totalTokens).toBe(expected);
  });

  it('preserves pinned-fact priority and drops the lowest priority first', () => {
    const out = buildContext({
      contextTokens: 4096,
      systemPrompt: 'sys',
      pinnedFacts: ['zebra last', 'apple first'],
      recentTurns: [turn('q')],
      memories: [],
    });
    // Caller order kept: no alphabetical re-sort.
    expect(out.pinnedFacts).toEqual(['zebra last', 'apple first']);
    const a = `${big(100)}a`;
    const b = `${big(100)}b`;
    const c = `${big(100)}c`;
    const tight = buildContext({
      contextTokens: 2048,
      systemPrompt: 'sys',
      pinnedFacts: [a, b, c],
      recentTurns: [turn('latest')],
      memories: [],
    });
    // Over the facts cap: the last entry (lowest priority) drops first.
    expect(tight.pinnedFacts).toEqual([a, b]);
  });

  it('never mutates the caller turn objects when truncating', () => {
    const latest = turn(big(2000));
    const before = latest.content;
    const out = buildContext({
      contextTokens: 300,
      systemPrompt: 'sys',
      pinnedFacts: [],
      recentTurns: [latest],
      memories: [],
    });
    expect(out.recentTurns[0]!.content.length).toBeLessThan(before.length);
    expect(latest.content).toBe(before);
  });
});
