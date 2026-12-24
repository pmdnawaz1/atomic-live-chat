import { describe, expect, it } from '@jest/globals';
import { buildDraftPrefix, draftTokenAgrees } from './speculation';

describe('draftTokenAgrees', () => {
  it('accepts an exact word', () => {
    expect(draftTokenAgrees('Paris', 'paris')).toBe(true);
  });
  it('accepts a subword prefix from the target tokenizer', () => {
    expect(draftTokenAgrees('Par', 'paris')).toBe(true);
  });
  it('rejects a disagreement', () => {
    expect(draftTokenAgrees('London', 'paris')).toBe(false);
  });
  it('never accepts an empty verdict', () => {
    expect(draftTokenAgrees('', 'paris')).toBe(false);
  });
});

describe('buildDraftPrefix', () => {
  const history = [
    { role: 'user', content: 'Where is the Eiffel Tower located?' },
    {
      role: 'assistant',
      content: 'The Eiffel Tower is located in Paris, the capital of France.',
    },
  ];

  it('drafts from a matching assistant turn', () => {
    const draft = buildDraftPrefix({
      query: 'Where is the Eiffel Tower located?',
      history,
    });
    expect(draft).not.toBeNull();
    expect(draft!.source).toBe('history');
    expect(draft!.text.toLowerCase()).toContain('paris');
  });

  it('drafts from a web passage when chat history has no match', () => {
    const draft = buildDraftPrefix({
      query: 'Japan island nation capital',
      history: [],
      webBlock: 'Japan is an island nation. The capital of Japan is Tokyo today.',
    });
    expect(draft).not.toBeNull();
    expect(draft!.source).toBe('web');
    expect(draft!.text.toLowerCase()).toContain('tokyo');
  });

  it('returns null for short or unmatched queries', () => {
    expect(buildDraftPrefix({ query: 'hi there', history })).toBeNull();
    expect(
      buildDraftPrefix({ query: 'completely unrelated quantum buoyancy', history })
    ).toBeNull();
  });

  it('needs at least two words in the drafted answer', () => {
    const draft = buildDraftPrefix({
      query: 'capital of Japan',
      history: [],
      facts: ['capital of Japan: Tokyo'],
    });
    // A one-word fact cannot be verified by the last-token check, so it is
    // deliberately not drafted.
    expect(draft).toBeNull();
  });
});
