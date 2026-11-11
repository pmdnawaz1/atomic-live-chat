import { describe, expect, it } from '@jest/globals';
import { cleanAssistantReply, sanitizeModelText } from './sanitize';

describe('sanitizeModelText', () => {
  it('strips a leaked ChatML role header', () => {
    expect(sanitizeModelText('<|im_start|>assistant\nHi there.')).toBe('Hi there.');
  });

  it('strips trailing end tokens', () => {
    expect(sanitizeModelText('Done.<|im_end|>')).toBe('Done.');
  });

  it('strips Gemma turn markers', () => {
    expect(sanitizeModelText('<start_of_turn>model\nHello<end_of_turn>')).toBe('Hello');
  });

  it('leaves ordinary text and inline code alone', () => {
    const text = 'Use `a < b` and <b>bold</b> carefully.';
    expect(sanitizeModelText(text)).toBe(text);
  });

  it('does not drop a word "assistant" that is part of the answer', () => {
    expect(sanitizeModelText('assistant managers handle that.')).toBe(
      'assistant managers handle that.'
    );
  });
});

describe('cleanAssistantReply', () => {
  it('drops filler openers and recapitalizes', () => {
    expect(cleanAssistantReply('Sure! here is your plan.')).toBe('Here is your plan.');
  });

  it('drops source/bracket footer lines but keeps markdown links', () => {
    const reply = [
      'Gold is **$4,169** per ounce [2].',
      '',
      'Source references: [1], [2], [3]',
      '[Your response is concise and focused on the key points]',
      '(Sources: apmex, kitco)',
      'See [Kitco](https://kitco.com) for charts.',
    ].join('\n');
    expect(cleanAssistantReply(reply)).toBe(
      'Gold is **$4,169** per ounce [2].\n\nSee [Kitco](https://kitco.com) for charts.'
    );
  });

  it('leaves normal text untouched', () => {
    const text = '- **Kokuho** — Japanese drama [3]\n- **NAZA** — thriller [3]';
    expect(cleanAssistantReply(text)).toBe(text);
  });
  it('keeps a bold line that carries a value', () => {
    const reply = ['**The search results show 32 °C.**', '- **Kokuho** — Japanese drama [3]'].join(
      '\n'
    );
    expect(cleanAssistantReply(reply)).toContain('32 °C');
  });

  it('still drops a narration line that only looks like a bullet', () => {
    // "**…**" is bold, not a list marker — the narration must be cleaned.
    const reply =
      '**The weather today is being discussed in various sources.**  \n' +
      '- **Rampur** is currently warm, around 35°C, sunny.  ';
    expect(cleanAssistantReply(reply)).not.toContain('various sources');
    expect(cleanAssistantReply(reply)).toContain('35°C');
  });
});

describe('meta sentences', () => {
  it('drops sentences that only talk about the search, keeps facts and list items', () => {
    const reply = [
      'The best laptops for students in 2026 are highlighted across multiple sources. The **MacBook Air M5** leads [1].',
      "Here's a quick breakdown from the results:",
      '- **Dell XPS 13** — light and fast, highlighted across multiple sources [2]',
      'You can find more details on the official Apple website.',
      'Source numbers: 1, 2',
    ].join('\n');
    expect(cleanAssistantReply(reply)).toBe(
      'The **MacBook Air M5** leads [1].\n\n- **Dell XPS 13** — light and fast, highlighted across multiple sources [2]'
    );
  });
});

describe('source-summary openers', () => {
  it('drops the "results provide / here are the key points" scaffolding', () => {
    const reply = [
      'The search results provide information about weather forecasts for Amberpet. Here are the key points:',
      '',
      '- Amberpet Weather Today mentions live forecasts and radar data.',
      '- AccuWeather offers a weather map with local conditions.',
      'Each source gives specific details about the weather in the region.',
    ].join('\n');
    expect(cleanAssistantReply(reply)).toBe(
      '- Amberpet Weather Today mentions live forecasts and radar data.\n- AccuWeather offers a weather map with local conditions.'
    );
  });

  it('keeps a meta sentence that carries the value', () => {
    expect(cleanAssistantReply('The search results show 32 °C.\nBring a jacket.')).toBe(
      'The search results show 32 °C.\nBring a jacket.'
    );
  });

  it('keeps an all-meta answer rather than returning an empty bubble', () => {
    expect(cleanAssistantReply('The search results provide information about the topic.')).toBe(
      'The search results provide information about the topic.'
    );
  });
});

describe('greeting openers', () => {
  it('strips "Hello!" in front of a real answer', () => {
    const answer =
      'Hello! The latest race was won by **Max Verstappen** at the Bahrain GP in Malaysia [5], after a long rain delay at the start.';
    expect(cleanAssistantReply(answer)).toBe(
      'The latest race was won by **Max Verstappen** at the Bahrain GP in Malaysia [5], after a long rain delay at the start.'
    );
  });

  it('keeps a greeting that is the whole reply', () => {
    expect(cleanAssistantReply('Hello! What can I help you with today?')).toBe(
      'Hello! What can I help you with today?'
    );
  });
});
