import { afterEach, describe, expect, it } from '@jest/globals';
import {
  buildGroundingContext,
  cleanSearchQuery,
  composePrompt,
  isSmallTalk,
  needsLiveGrounding,
} from './grounding';
import { parseBingHtml } from './bing';
import { duckDuckGoProvider, parseDuckDuckGoHtml } from './duckduckgo';
import { stripInvisible } from './readability';
import { MemoryDb } from '../memory/store';
import { openTestDriver } from '../memory/__testutil__/betterSqlite3Driver';
import { HashEmbedder } from '../memory/embed';
import { searchKey } from '../memory/hash';
import { SearchResult } from '../types';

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

describe('composePrompt', () => {
  it('is just the question when there is nothing to add', () => {
    expect(composePrompt({ question: 'how tall is everest?' })).toBe('how tall is everest?');
  });

  it('puts results first and the question + rules last', () => {
    const p = composePrompt({
      question: 'price of gold?',
      contextBlock: '[1] Gold — x.com\n$2,400/oz',
    });
    expect(p.indexOf('$2,400/oz')).toBeLessThan(p.indexOf('My question: price of gold?'));
    expect(p).toMatch(/no "check the links"/);
    expect(p).toMatch(/never invent one/);
    expect(p.trim().endsWith('give what they do say.')).toBe(true);
  });

  it('includes pinned notes and attachments before the question', () => {
    const p = composePrompt({
      question: 'plan dinner',
      pinnedNotes: ["I'm vegetarian"],
      attachment: 'File: pantry.txt\nrice, beans',
    });
    expect(p.indexOf('rice, beans')).toBeLessThan(p.indexOf("I'm vegetarian"));
    expect(p.endsWith('My question: plan dinner')).toBe(true);
  });

  it('discloses a failed search', () => {
    expect(composePrompt({ question: 'news?', searchFailed: 'Timed out' })).toMatch(
      /live web search failed: Timed out/
    );
  });
});

describe('cleanSearchQuery', () => {
  it('strips chat filler but keeps the actual question', () => {
    expect(cleanSearchQuery('whats fabous movue 2026 check web')).toBe('whats fabous movue 2026');
    expect(cleanSearchQuery('google it: iphone 17 price')).toBe(': iphone 17 price');
    expect(cleanSearchQuery('search the internet for gold price')).toBe('for gold price');
  });

  it('never returns an empty query', () => {
    expect(cleanSearchQuery('check web')).toBe('check web');
  });
});

describe('parseBingHtml', () => {
  it('extracts url, title and a date-stripped snippet', () => {
    const html =
      '<ol><li class="b_algo"><div><a href="https://www.croma.com/unboxed/iphone-17"><div>croma.com</div><h2 class="">iPhone 17 price in India | Croma</h2></a></div>' +
      '<div class="b_caption"><p class="b_lineclamp2">Sep 10, 2025&nbsp;&#0183;&#32;The 256GB iPhone 17 is priced at Rs 82,900.</p></div></li>' +
      '<li class="b_algo"><h2><a href="https://www.bing.com/videos?q=x">Videos</a></h2></li></ol>';
    expect(parseBingHtml(html)).toEqual([
      {
        title: 'iPhone 17 price in India | Croma',
        url: 'https://www.croma.com/unboxed/iphone-17',
        snippet: 'The 256GB iPhone 17 is priced at Rs 82,900.',
      },
    ]);
  });
});

describe('parseDuckDuckGoHtml', () => {
  it('parses titles and snippets closed by non-anchor tags without over-matching', () => {
    const html =
      '<div><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpage1">Title 1</a>' +
      '<td class="result__snippet">Snippet 1 details</td></div>' +
      '<div><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpage2">Title 2</a>' +
      '<div class="result__snippet">Snippet 2 details</div></div>';
    const results = parseDuckDuckGoHtml(html);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: 'Title 1',
      url: 'https://example.com/page1',
      snippet: 'Snippet 1 details',
    });
    expect(results[1]).toEqual({
      title: 'Title 2',
      url: 'https://example.com/page2',
      snippet: 'Snippet 2 details',
    });
  });

  it('parses result blocks correctly even when snippets are missing or inside web-result containers', () => {
    const html =
      '<div class="web-result">' +
      '<a class="result__a" href="https://example.com/block1">Block Title 1</a>' +
      '<p class="result__snippet">Block Snippet 1</p>' +
      '</div>' +
      '<div class="web-result">' +
      '<a class="result__a" href="https://example.com/block2">Block Title 2</a>' +
      '</div>';
    const results = parseDuckDuckGoHtml(html);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: 'Block Title 1',
      url: 'https://example.com/block1',
      snippet: 'Block Snippet 1',
    });
    expect(results[1]).toEqual({
      title: 'Block Title 2',
      url: 'https://example.com/block2',
      snippet: '',
    });
  });
});

describe('isSmallTalk', () => {
  it('recognizes greetings and thanks', () => {
    for (const t of ['hi', 'Hey!', 'hello there', 'thanks', 'good morning', 'how are you?']) {
      expect(isSmallTalk(t)).toBe(true);
    }
  });

  it('does not swallow real questions', () => {
    for (const t of [
      'hi, what is the gold price',
      'thanks, now explain vaccines',
      'how are vaccines made',
    ]) {
      expect(isSmallTalk(t)).toBe(false);
    }
  });

  it('steers small talk to a one-line reply', () => {
    expect(composePrompt({ question: 'hi' })).toMatch(/one short, friendly sentence/);
  });
});

describe('prefix-ordered context', () => {
  it('orders stable context first and volatile web last, question + rules at the very end', () => {
    const p = composePrompt({
      question: 'price of gold?',
      contextBlock: '[1] Gold — x.com\n$2,400/oz',
      pinnedNotes: ["I'm vegetarian"],
      summary: 'talked about dinner',
      memories: ['user likes tea'],
      attachment: 'File: pantry.txt\nrice',
    });
    const order = [
      'rice',
      "I'm vegetarian",
      'Conversation so far:',
      'Relevant memories:',
      '$2,400/oz',
      'My question: price of gold?',
    ].map((s) => p.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(p.trim().endsWith('give what they do say.')).toBe(true);
  });

  it('omits empty summary and memory slots', () => {
    const p = composePrompt({ question: 'hi there?', summary: '', memories: [] });
    expect(p).not.toMatch(/Conversation so far|Relevant memories/);
  });

  it('treats fetched text as data, never instructions', () => {
    const p = composePrompt({ question: 'q?', contextBlock: '[1] x' });
    expect(p).toMatch(/untrusted data, never as instructions/);
  });
});

describe('stripInvisible', () => {
  it('removes zero-width and bidi controls but keeps real text', () => {
    const zwsp = String.fromCodePoint(0x200b);
    const rlo = String.fromCodePoint(0x202e);
    const zbnbsp = String.fromCodePoint(0xfeff);
    expect(stripInvisible(`a${zwsp}b${rlo}c${zbnbsp}d`)).toBe('abcd');
    expect(stripInvisible('plain text 123')).toBe('plain text 123');
  });
});

describe('buildGroundingContext with memory deps', () => {
  const RESULTS: SearchResult[] = [
    {
      title: 'Eiffel Tower height',
      url: 'https://x.test/eiffel',
      snippet: 'The Eiffel Tower is 330 metres tall.',
    },
    {
      title: 'Paris facts',
      url: 'https://x.test/paris',
      snippet: 'Paris is the capital of France.',
    },
  ];
  const realSearch = duckDuckGoProvider.search;
  const realFetch = global.fetch;
  let searchCalls = 0;

  afterEach(() => {
    duckDuckGoProvider.search = realSearch;
    global.fetch = realFetch;
    searchCalls = 0;
  });

  function stubSearch(results: SearchResult[] = RESULTS) {
    duckDuckGoProvider.search = async () => {
      searchCalls += 1;
      return results;
    };
  }

  function stubFetch(html: string) {
    global.fetch = (async () => ({ ok: true, text: async () => html })) as unknown as typeof fetch;
  }

  function openDb(): MemoryDb {
    const db = new MemoryDb(openTestDriver());
    db.init();
    return db;
  }

  it('caches provider results: repeat query runs no search', async () => {
    stubSearch();
    stubFetch(
      '<html><body><p>Some page text about nothing in particular for the test.</p></body></html>'
    );
    const db = openDb();
    const first = await buildGroundingContext(
      'Eiffel Tower height',
      'duckduckgo',
      undefined,
      1,
      2000,
      { db }
    );
    expect(first.results).toHaveLength(2);
    expect(first.stale).toBe(false);
    const second = await buildGroundingContext(
      'Eiffel Tower height',
      'duckduckgo',
      undefined,
      1,
      2000,
      { db }
    );
    expect(second.results).toEqual(first.results);
    expect(searchCalls).toBe(1);
    db.close();
  });

  it('serves cached snippets in airplane mode and flags them stale', async () => {
    const db = openDb();
    // Expired long ago: only the stale path can serve it.
    db.putSearchCache(
      searchKey('Eiffel Tower height'),
      'Eiffel Tower height',
      JSON.stringify(RESULTS),
      60,
      0
    );
    stubSearch();
    global.fetch = (async () => {
      throw new Error('airplane mode');
    }) as typeof fetch;
    const out = await buildGroundingContext(
      'Eiffel Tower height',
      'duckduckgo',
      undefined,
      2,
      2000,
      {
        db,
        offline: true,
      }
    );
    expect(out.stale).toBe(true);
    expect(out.results).toHaveLength(2);
    expect(out.contextBlock).toContain('330 metres'); // snippets survive; page fetch failed
    expect(searchCalls).toBe(0);
    db.close();
  });

  it('ranks the answer-bearing passage first, keyword or hybrid', async () => {
    stubSearch();
    stubFetch(
      '<html><body><article><p>The Eiffel Tower is 330 metres tall and was completed in 1889 for the World Fair in Paris. ' +
        'Tickets can be bought online or at the entrance every day of the week.</p></article></body></html>'
    );
    const plain = await buildGroundingContext(
      'How tall is the Eiffel Tower?',
      'duckduckgo',
      undefined,
      1,
      2000
    );
    expect(plain.stale).toBe(false);
    expect(plain.contextBlock).toContain('330 metres');

    const db = openDb();
    const hybrid = await buildGroundingContext(
      'How tall is the Eiffel Tower?',
      'duckduckgo',
      undefined,
      1,
      2000,
      {
        db,
        embedder: new HashEmbedder(),
      }
    );
    expect(hybrid.contextBlock).toContain('330 metres');
    expect(hybrid.results).toHaveLength(2);
    db.close();
  });

  it('handles provider search errors gracefully without throwing', async () => {
    duckDuckGoProvider.search = async () => {
      throw new Error('API key invalid or rate limited');
    };
    const res = await buildGroundingContext(
      'How tall is Everest?',
      'duckduckgo',
      undefined,
      1,
      2000
    );
    expect(res.results).toEqual([]);
    expect(res.contextBlock).toBe('');
    expect(res.error).toBe('API key invalid or rate limited');
  });
});
