import { describe, expect, it } from '@jest/globals';
import {
  PAGE_CONTEXT_CHARS,
  PAGE_TEXT_SCRIPT,
  composePageContextBlock,
  parsePageTextMessage,
  samePageUrl,
} from './pageContext';

describe('samePageUrl', () => {
  it('ignores a trailing slash but nothing else', () => {
    expect(samePageUrl('https://x.com/', 'https://x.com')).toBe(true);
    expect(samePageUrl('https://x.com/a', 'https://x.com/b')).toBe(false);
  });
});

describe('parsePageTextMessage', () => {
  it('accepts our page-text post', () => {
    expect(
      parsePageTextMessage(JSON.stringify({ type: 'page-text', url: 'https://x.com', text: 'hi' }))
    ).toEqual({ url: 'https://x.com', text: 'hi' });
  });
  it('rejects anything else without throwing', () => {
    expect(parsePageTextMessage('not json')).toBeNull();
    expect(parsePageTextMessage(JSON.stringify({ type: 'other' }))).toBeNull();
    expect(
      parsePageTextMessage(JSON.stringify({ type: 'page-text', url: 42, text: 'x' }))
    ).toBeNull();
    expect(parsePageTextMessage(null)).toBeNull();
    expect(parsePageTextMessage({ type: 'page-text' })).toBeNull();
  });
  it('keeps the injected script Android-safe (trailing true)', () => {
    expect(PAGE_TEXT_SCRIPT.trimEnd().endsWith('true;')).toBe(true);
    expect(PAGE_TEXT_SCRIPT).toContain('innerText');
  });
});

describe('composePageContextBlock', () => {
  const base = { label: 'Example', url: 'https://example.com' };
  it('prefers rendered DOM text over the re-fetch', () => {
    const out = composePageContextBlock({ ...base, renderedText: 'rendered', fetchedText: 'raw' });
    expect(out.hasContent).toBe(true);
    expect(out.block).toContain('rendered');
    expect(out.block).not.toContain('raw');
  });
  it('falls back to fetched text when no DOM text was captured', () => {
    const out = composePageContextBlock({ ...base, renderedText: '  ', fetchedText: 'fetched' });
    expect(out.hasContent).toBe(true);
    expect(out.block).toContain('fetched');
  });
  it('clips long bodies to the context budget', () => {
    const out = composePageContextBlock({
      ...base,
      renderedText: 'x'.repeat(PAGE_CONTEXT_CHARS + 100),
      fetchedText: null,
    });
    expect(out.block).toContain('…');
    expect(out.block.length).toBeLessThan(PAGE_CONTEXT_CHARS + 200);
  });
  it('flags URL-only blocks so the caller notifies instead of celebrating', () => {
    const out = composePageContextBlock({ ...base, renderedText: null, fetchedText: null });
    expect(out.hasContent).toBe(false);
    expect(out.block).toContain('https://example.com');
  });
});
