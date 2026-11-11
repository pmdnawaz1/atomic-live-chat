import { describe, expect, it } from '@jest/globals';
import {
  chunkText,
  chunkTextLong,
  consensusTerms,
  extractEvidenceLines,
  hasEvidence,
  queryTerms,
  rankChunks,
  rankChunksLong,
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
    const titles = [
      'Best 25 Movies of 2026 - IMDb',
      '2026 Movies | MovieWeb',
      'Best Movies of 2026 (So Far)',
    ];
    const extra = consensusTerms(titles);
    expect(extra).toEqual(expect.arrayContaining(['best', 'movies', '2026']));
    // A one-letter typo is tolerated, so the passage is found even without
    // the consensus terms.
    expect(rankChunks(LIST, 'whats fabous movue', []).length).toBeGreaterThan(0);
    const ranked = rankChunks(LIST, 'whats fabous movue', extra);
    expect(ranked[0]?.chunk).toMatch(/Kokuho/);
  });

  it('still finds nothing for a query about something else entirely', () => {
    expect(rankChunks(LIST, 'zzz qqq', []).length).toBe(0);
  });

  it('treats chat filler as stopwords', () => {
    expect(queryTerms('whats fabous movue 2026 check web')).toEqual(['fabous', 'movue', '2026']);
  });
});

describe('long passages', () => {
  const ARTICLE = [
    'The Eiffel Tower is 330 metres tall and was completed in 1889 for the World Fair in Paris, France.',
    'Tickets can be bought online or at the entrance, and queues are longest in the summer months of the year.',
    'Gustave Eiffel and his company designed and built the tower over roughly two years of hard work.',
    'The tower was the tallest structure in the world until the Chrysler Building opened in New York.',
    'Millions of visitors climb its stairs or ride the lifts to the viewing platforms every single year.',
  ].join('\n');

  it('merges sentence chunks toward ~1000 chars', () => {
    const short = chunkText(ARTICLE);
    const long = chunkTextLong(ARTICLE);
    expect(short.length).toBeGreaterThan(long.length);
    expect(long.length).toBeGreaterThan(0);
    expect(long[0]!.length).toBeGreaterThan(300);
    expect(long.every((c) => c.length <= 1100)).toBe(true);
  });

  it('ranks the answer-bearing long passage first', () => {
    const ranked = rankChunksLong(ARTICLE, 'How tall is the Eiffel Tower?');
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0]!.chunk).toContain('330 metres');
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

  it('does not count substring accidents as hits', () => {
    const q = 'stock price today';
    expect(
      resultRelevance(q, [{ title: 'Livestock farming guide', snippet: 'cattle and feed' }])
    ).toBe(0);
    expect(resultRelevance(q, [{ title: 'AAPL stock price', snippet: 'quote and chart' }])).toBe(1);
  });
});

describe('whole-word matching', () => {
  it('does not match stock in livestock or cats in certificate', () => {
    const livestock =
      'Livestock farming covers cattle, feed schedules and pasture rotation for ranchers.';
    expect(rankChunks(livestock, 'stock price today', [])).toHaveLength(0);
    const certs =
      'This certificate program documents completion with an official seal for graduates.';
    expect(rankChunks(certs, 'lost cats near me', [])).toHaveLength(0);
  });

  it('matches plurals both ways without conflating news and new', () => {
    const movies = 'The best movie of the year surprised critics and audiences alike last weekend.';
    expect(rankChunks(movies, 'best movies 2026', []).length).toBeGreaterThan(0);
    const cats = 'Lost cats are often found near home within the first two days.';
    expect(rankChunks(cats, 'lost cat near me', []).length).toBeGreaterThan(0);
    const fresh = 'A brand new day for the whole neighborhood after the long storm.';
    expect(rankChunks(fresh, 'latest news today', [])).toHaveLength(0);
  });

  it('still matches words the old stemmer mangled', () => {
    const glass = 'The glass screen on this phone scratches more easily than expected.';
    expect(rankChunks(glass, 'phone glass durability', []).length).toBeGreaterThan(0);
  });
});

describe('evidence lines', () => {
  const PAGE = [
    'Chevron Left Today Hourly 10 Day Monthly Allergies Air Quality',
    'Hyderabad — Agra Ahmedabad Amritsar Bengaluru Chennai Delhi Mumbai',
    'Today, Hyderabad is set to face a notably hot day, with temperatures spiking to 32 °C and 21.5 °C at night.',
    'Weather News — Dog rescued after 50 hours alone in Alaska.',
    'Hyderabad feels like 30 °C with 71% humidity.',
  ].join('\n');

  it('keeps value sentences and rejects nav or off-topic numbers', () => {
    const lines = extractEvidenceLines(PAGE, 'weather today', [], ['hyderabad']);
    expect(lines.some((l) => l.text.includes('32 °C'))).toBe(true);
    expect(lines.some((l) => l.text.includes('71%'))).toBe(true);
    expect(lines.some((l) => l.text.includes('Chevron'))).toBe(false);
    expect(lines.some((l) => l.text.includes('Dog rescued'))).toBe(false);
  });

  it('does not split a decimal temperature into two sentences', () => {
    const lines = extractEvidenceLines(
      'In Hyderabad the low is 21.5 °C tonight.',
      'weather tonight',
      [],
      ['hyderabad']
    );
    expect(lines[0]?.text).toContain('21.5 °C');
    expect(lines[0]?.text).toContain('tonight');
  });

  it('recognises values for snippet gating', () => {
    expect(hasEvidence('A high of 32 °C.')).toBe(true);
    expect(hasEvidence('Offers a weather map and hourly radar.')).toBe(false);
  });
});

describe('typo tolerance', () => {
  it("accepts the engine's spelling correction instead of rejecting it", () => {
    const weather = [{ title: 'Hyderabad Weather Today', snippet: "Today's weather in Hyderabad" }];
    // The engine corrected "wather" to "weather": the results are right.
    expect(resultRelevance('whats the wather like today', weather)).toBeGreaterThan(0.5);
  });

  it('still rejects results for a different topic', () => {
    const whatsapp = [{ title: 'WhatsApp Web', snippet: 'Use WhatsApp on your browser and phone' }];
    expect(resultRelevance('whats the wather like today', whatsapp)).toBeLessThan(0.6);
  });

  it('counts a corrected word when ranking passages', () => {
    const page = 'Today Hyderabad is set to face a hot day, with temperatures spiking to 32 °C.';
    expect(rankChunks(page, 'wather in hyderabad today', []).length).toBeGreaterThan(0);
  });
});

describe('table rows', () => {
  const STOCKS = [
    'Stock movers for the trading session with live price updates every minute.',
    'AAPL · Apple Inc. price and change summary for today.',
    '| AAPL | 232.50 | +1.2% |',
    '| MSFT | 428.10 | -0.4% |',
    'Home | News | Sport | Weather | Contact',
  ].join('\n');

  it('keeps pipe-delimited data rows instead of dropping them as menus', () => {
    const chunks = chunkText(STOCKS);
    expect(chunks.some((c) => c.includes('AAPL') && c.includes('232.50'))).toBe(true);
    expect(chunks.some((c) => c.includes('MSFT') && c.includes('428.10'))).toBe(true);
    expect(chunks.some((c) => c.includes('Home | News'))).toBe(false);
  });

  it('ranks the matching table row for stock queries', () => {
    const out = selectRelevantPassages(STOCKS, 'AAPL stock price', 200);
    expect(out).toContain('232.50');
  });
});
