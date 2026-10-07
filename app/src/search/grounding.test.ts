import { describe, expect, it } from '@jest/globals';
import { cleanSearchQuery, composePrompt, isSmallTalk, needsLiveGrounding } from './grounding';
import { parseBingHtml } from './bing';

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
    const p = composePrompt({ question: 'price of gold?', contextBlock: '[1] Gold — x.com\n$2,400/oz' });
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

describe('isSmallTalk', () => {
  it('recognizes greetings and thanks', () => {
    for (const t of ['hi', 'Hey!', 'hello there', 'thanks', 'good morning', 'how are you?']) {
      expect(isSmallTalk(t)).toBe(true);
    }
  });

  it('does not swallow real questions', () => {
    for (const t of ['hi, what is the gold price', 'thanks, now explain vaccines', 'how are vaccines made']) {
      expect(isSmallTalk(t)).toBe(false);
    }
  });

  it('steers small talk to a one-line reply', () => {
    expect(composePrompt({ question: 'hi' })).toMatch(/one short, friendly sentence/);
  });
});
