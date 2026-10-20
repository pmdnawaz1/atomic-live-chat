import { describe, expect, it } from '@jest/globals';
import { parseClassifyIntent } from './classify';

describe('parseClassifyIntent', () => {
  it('parses exact labels', () => {
    expect(parseClassifyIntent('chat')).toBe('chat');
    expect(parseClassifyIntent('web_search')).toBe('web_search');
    expect(parseClassifyIntent('memory_recall')).toBe('memory_recall');
    expect(parseClassifyIntent('tool_action')).toBe('tool_action');
  });

  it('finds the label inside a chatty reply, case-insensitively', () => {
    expect(parseClassifyIntent('I think this is Web_Search.')).toBe('web_search');
    expect(parseClassifyIntent('Label: MEMORY_RECALL!')).toBe('memory_recall');
  });

  it('takes the first label when several appear', () => {
    expect(parseClassifyIntent('chat or web_search? web_search')).toBe('chat');
  });

  it('throws on replies with no label so the caller keeps the rules answer', () => {
    expect(() => parseClassifyIntent('Hmm, let me think about that.')).toThrow();
    expect(() => parseClassifyIntent('')).toThrow();
  });

  it('does not match label substrings inside other words', () => {
    // \b guards: 'chateau' must not read as the chat label.
    expect(() => parseClassifyIntent('the chateau gardens')).toThrow();
  });
});
