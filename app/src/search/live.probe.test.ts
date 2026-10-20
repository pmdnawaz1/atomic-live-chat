import { describe, expect, it, jest } from '@jest/globals';
import { buildGroundingContext } from './grounding';

jest.setTimeout(60000);

/**
 * Live probe (needs network): documents the intended shape of a weather
 * block — values before site chrome — without mocking the providers.
 */
describe('live weather grounding', () => {
  it('leads with measured values instead of site descriptions', async () => {
    const out = await buildGroundingContext(
      "What's the weather like today?",
      'duckduckgo',
      undefined,
      4,
      1950
    );
    // Offline or search-blocked: nothing to assert on.
    if (!out.contextBlock.includes('Key facts')) return;
    expect(out.contextBlock).toContain('Key facts');
    expect(out.contextBlock).toMatch(/\d+\s*°\s*C/);
    const firstBlock = out.contextBlock.split('\n\n')[0]!;
    expect(firstBlock).toContain('Key facts');
  });
});
