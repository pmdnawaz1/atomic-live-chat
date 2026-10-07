import { describe, expect, it } from '@jest/globals';
import {
  chunkText,
  consensusTerms,
  queryTerms,
  rankChunks,
  resultRelevance,
  selectRelevantPassages,
} from './passages';

const PAGE = [
  'Home | News | Sport | Weather | Contact',
  'Accept cookies',
  'We use cookies to improve your experience on our website and for marketing purposes.',
  'The Eiffel Tower is 330 metres tall and was completed in 1889 for the World Fair in Paris.',
  'Tickets can be bought online or at the entrance, and queues are longest in summer months.',
  'Gustave Eiffel’s company designed and built the tower over roughly two years of work.',
  'Subscribe to our newsletter for the best travel deals delivered straight to your inbox.',
].join('\n');

describe('queryTerms', () => {
  it('drops stopwords and filler, keeps content words and numbers', () => {
    expect(queryTerms('How tall is the Eiffel Tower today?')).toEqual(['tall', 'eiffel', 'tower']);
    expect(queryTerms('iPhone 17 price')).toEqual(['iphone', '17', 'price']);
  });
});

describe('chunkText', () => {
  it('drops menu bars and short UI fragments', () => {
    const chunks = chunkText(PAGE);
    expect(chunks.some((c) => c.includes('Home | News'))).toBe(false);
    expect(chunks.some((c) => c === 'Accept cookies')).toBe(false);
    expect(chunks.some((c) => c.includes('330 metres'))).toBe(true);
  });
});

describe('selectRelevantPassages', () => {
  it('puts the answer-bearing sentence first instead of page boilerplate', () => {
    const out = selectRelevantPassages(PAGE, 'How tall is the Eiffel Tower?', 120);
    expect(out).toContain('330 metres');
    expect(out).not.toContain('cookies');
  });

  it('keeps the original reading order of picked passages', () => {
    const out = selectRelevantPassages(PAGE, 'Eiffel tower built 1889', 400);
    expect(out.indexOf('330 metres')).toBeLessThan(out.indexOf('Gustave Eiffel'));
  });

  it('falls back to leading content when nothing matches', () => {
    const out = selectRelevantPassages(PAGE, 'zzz qqq', 100);
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(100);
  });

  it('returns empty for pages with no real text', () => {
    expect(selectRelevantPassages('Home | A | B | C\nOK', 'anything', 200)).toBe('');
  });
});

describe('list articles', () => {
  const LIST = [
    'Menu',
    'Films',
    'TV',
    '1. Kokuho',
    "Japan's all-time highest-grossing live-action movie, it took home 11 Japanese Academy Prizes this year.",
    '2. The Long Walk',
    'Photograph: Black Bear',
    'A tense, stripped-down survival story that became the surprise box-office hit of the spring season.',
    '© 2026 Time Out England Limited and affiliated companies. All rights reserved.',
  ].join('\n');

  it('keeps the item name from the heading above each paragraph', () => {
    const chunks = chunkText(LIST);
    expect(chunks[0]).toMatch(/^1\. Kokuho — Japan/);
    expect(chunks[1]).toMatch(/^2\. The Long Walk — /);
  });

  it('drops menus and copyright boilerplate', () => {
    const chunks = chunkText(LIST);
    expect(chunks.some((c) => /Menu|©|rights reserved/.test(c))).toBe(false);
  });

  it('uses consensus title terms when the query is typo-ridden', () => {
    const titles = ['Best 25 Movies of 2026 - IMDb', '2026 Movies | MovieWeb', 'Best Movies of 2026 (So Far)'];
    const extra = consensusTerms(titles);
    expect(extra).toEqual(expect.arrayContaining(['best', 'movies', '2026']));
    expect(rankChunks(LIST, 'whats fabous movue', [])).toHaveLength(0);
    const ranked = rankChunks(LIST, 'whats fabous movue', extra);
    expect(ranked[0]?.chunk).toMatch(/Kokuho/);
  });

  it('treats chat filler as stopwords', () => {
    expect(queryTerms('whats fabous movue 2026 check web')).toEqual(['fabous', 'movue', '2026']);
  });
});

describe('resultRelevance', () => {
  it('flags result sets for the wrong query', () => {
    const wrong = [
      { title: 'BEST | English meaning - Cambridge Dictionary', snippet: 'best adjective' },
      { title: 'Best Buy | Official Online Store', snippet: 'Shop now' },
    ];
    const right = [
      { title: 'Best Laptops for Students in 2026', snippet: 'Our picks for college' },
    ];
    const q = 'best laptops for students in 2026';
    expect(resultRelevance(q, wrong)).toBeLessThan(0.6);
    expect(resultRelevance(q, right)).toBe(1);
  });
});
