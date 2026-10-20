import { describe, expect, it } from '@jest/globals';
import {
  applyIncomingUrl,
  closeTabState,
  newTabId,
  normalizeUrl,
  resolveActiveTab,
  shortLabel,
} from './tabs';

const HOME = 'https://duckduckgo.com/';

describe('newTabId', () => {
  it('is unique across rapid successive tabs', () => {
    const ids = new Set(Array.from({ length: 100 }, () => newTabId()));
    expect(ids.size).toBe(100);
  });
});

describe('normalizeUrl', () => {
  it('passes through http(s) URLs and builds searches otherwise', () => {
    expect(normalizeUrl('https://example.com/x')).toBe('https://example.com/x');
    expect(normalizeUrl('example.com/x')).toBe('https://example.com/x');
    expect(normalizeUrl('  ')).toBe(HOME);
    expect(normalizeUrl('cats')).toBe('https://duckduckgo.com/?q=cats');
  });
});

describe('shortLabel', () => {
  it('strips www and survives garbage', () => {
    expect(shortLabel('https://www.example.com/page')).toBe('example.com');
    expect(shortLabel('not a url')).toBe('New tab');
  });
});

describe('resolveActiveTab', () => {
  it('falls back to the first tab for null/unknown ids', () => {
    const tabs = [
      { id: 'a', url: HOME },
      { id: 'b', url: 'https://x.com' },
    ];
    expect(resolveActiveTab(tabs, null)).toEqual(tabs[0]);
    expect(resolveActiveTab(tabs, 'gone')).toEqual(tabs[0]);
    expect(resolveActiveTab(tabs, 'b')).toEqual(tabs[1]);
  });
});

describe('applyIncomingUrl', () => {
  it('reuses the pristine home tab', () => {
    const tabs = [{ id: 'a', url: HOME }];
    const next = applyIncomingUrl(tabs, 'a', 'https://example.com', HOME);
    expect(next.tabs).toEqual([{ id: 'a', url: 'https://example.com' }]);
    expect(next.activeId).toBe('a');
    expect(next.addressInput).toBe('https://example.com');
  });

  it('opens distinct tabs for the same URL twice (no id collision)', () => {
    const tabs = [{ id: 'a', url: 'https://other.com' }];
    const first = applyIncomingUrl(tabs, 'a', 'https://example.com', HOME);
    const second = applyIncomingUrl(first.tabs, first.activeId, 'https://example.com', HOME);
    expect(second.tabs).toHaveLength(3);
    const ids = second.tabs.map((t) => t.id);
    expect(new Set(ids).size).toBe(3);
    expect(second.activeId).toBe(second.tabs[2]!.id);
  });
});

describe('closeTabState', () => {
  it('closing the last tab yields a fresh home tab with didReset', () => {
    const next = closeTabState([{ id: 'a', url: 'https://x.com' }], 'a', 'a', HOME);
    expect(next.didReset).toBe(true);
    expect(next.tabs).toHaveLength(1);
    expect(next.tabs[0]!.url).toBe(HOME);
    expect(next.activeId).toBe(next.tabs[0]!.id);
  });

  it('closing the active tab activates the last remaining one', () => {
    const tabs = [
      { id: 'a', url: HOME },
      { id: 'b', url: 'https://x.com' },
      { id: 'c', url: 'https://y.com' },
    ];
    const next = closeTabState(tabs, 'b', 'b', HOME);
    expect(next.didReset).toBe(false);
    expect(next.tabs.map((t) => t.id)).toEqual(['a', 'c']);
    expect(next.activeId).toBe('c');
  });

  it('closing a background tab keeps the active tab', () => {
    const tabs = [
      { id: 'a', url: HOME },
      { id: 'b', url: 'https://x.com' },
    ];
    const next = closeTabState(tabs, 'a', 'b', HOME);
    expect(next.tabs.map((t) => t.id)).toEqual(['a']);
    expect(next.activeId).toBe('a');
  });

  it('treats a null activeId as the first tab', () => {
    const tabs = [
      { id: 'a', url: HOME },
      { id: 'b', url: 'https://x.com' },
    ];
    const next = closeTabState(tabs, null, 'a', HOME);
    expect(next.tabs.map((t) => t.id)).toEqual(['b']);
    expect(next.activeId).toBe('b');
  });
});
