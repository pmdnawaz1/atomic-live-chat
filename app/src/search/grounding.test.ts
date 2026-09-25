import { describe, expect, it } from '@jest/globals';
import { needsLiveGrounding } from './grounding';

describe('needsLiveGrounding', () => {
  it('ignores substring false-positives', () => {
    expect(needsLiveGrounding('I know kung fu')).toBe(false);
    expect(needsLiveGrounding('Snowboarding tips for beginners')).toBe(false);
    expect(needsLiveGrounding('Call 2025550123 for info')).toBe(false);
  });

  it('fires on genuine freshness signals', () => {
    expect(needsLiveGrounding("What's the weather like today?")).toBe(true);
    expect(needsLiveGrounding('Who won the election in 2026?')).toBe(true);
    expect(needsLiveGrounding('Latest news on the flu season')).toBe(true);
    expect(needsLiveGrounding('Stock price of Apple right now')).toBe(true);
  });

  it('stays quiet on timeless questions', () => {
    expect(needsLiveGrounding('What did Camus mean by the absurd?')).toBe(false);
    expect(needsLiveGrounding('Explain the trolley problem')).toBe(false);
    expect(needsLiveGrounding('Fix the grammar in this paragraph')).toBe(false);
  });
});
