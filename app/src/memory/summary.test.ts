import { describe, expect, it } from '@jest/globals';
import { buildSummaryPrompt, extractiveSummary, rollSummary, summarizeAsync } from './summary';

describe('extractiveSummary', () => {
  it('keeps the first sentence of each turn within budget', () => {
    const out = extractiveSummary(
      [
        { role: 'user', content: 'My name is Sarfaraz. I like tea.' },
        { role: 'assistant', content: 'Nice to meet you!' },
      ],
      200
    );
    expect(out).toContain('Sarfaraz');
    expect(out).toContain('Nice to meet you!');
    expect(out).not.toContain('I like tea');
  });

  it('caps length with an ellipsis', () => {
    expect(
      extractiveSummary([{ role: 'user', content: 'a'.repeat(100) }], 20).length
    ).toBeLessThanOrEqual(21);
  });
});

describe('rollSummary', () => {
  it('appends new coverage and keeps the oldest over budget', () => {
    const prev = 'user: early stuff';
    const out = rollSummary(prev, [{ role: 'user', content: 'later decision: ship it' }], 1000);
    expect(out).toContain('early stuff');
    expect(out).toContain('ship it');
    // Over budget the tail sheds first: the oldest turns left the window
    // long ago, so the summary is the only place that still has them.
    const tight = rollSummary('a'.repeat(100), [{ role: 'user', content: 'b'.repeat(100) }], 60);
    expect(tight.length).toBeLessThanOrEqual(60);
    expect(tight).toContain('a');
    expect(tight).not.toContain('b');
  });

  it('cuts on a word boundary, never mid-word', () => {
    const tight = rollSummary('alpha beta gamma', [{ role: 'user', content: 'delta' }], 20);
    expect(tight).toBe('alpha beta gamma…');
  });
});

describe('summarizeAsync', () => {
  it('prefers the injected LLM and falls back on failure', async () => {
    const turns = [{ role: 'user', content: 'hello' }];
    await expect(
      summarizeAsync('prev', turns, { llmSummarize: async () => 'LLM PROSE' })
    ).resolves.toBe('LLM PROSE');
    await expect(
      summarizeAsync('prev', turns, {
        llmSummarize: () => Promise.reject(new Error('no model')),
      })
    ).resolves.toContain('prev');
    await expect(summarizeAsync(undefined, turns)).resolves.toContain('hello');
  });

  it('builds a merge prompt from previous summary plus turns', () => {
    const p = buildSummaryPrompt('prev', [{ role: 'user', content: 'new fact' }]);
    expect(p).toContain('prev');
    expect(p).toContain('new fact');
  });
});
