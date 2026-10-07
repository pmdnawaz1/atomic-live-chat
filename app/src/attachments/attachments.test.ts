import { describe, expect, it } from '@jest/globals';
import { buildAttachmentBlock, MAX_ATTACHMENT_CHARS } from './format';

describe('buildAttachmentBlock', () => {
  it('wraps file text in a context block', () => {
    const out = buildAttachmentBlock('notes.txt', 'hello world');
    expect(out.label).toBe('notes.txt');
    expect(out.block).toContain('notes.txt');
    expect(out.block).toContain('hello world');
  });

  it('truncates oversized files with a marker', () => {
    const out = buildAttachmentBlock('big.log', 'x'.repeat(MAX_ATTACHMENT_CHARS + 100));
    expect(out.block).toContain('[truncated]');
    expect(out.block.length).toBeLessThan(MAX_ATTACHMENT_CHARS + 200);
  });

  it('keeps files at exactly the cap intact', () => {
    const out = buildAttachmentBlock('exact.txt', 'y'.repeat(MAX_ATTACHMENT_CHARS));
    expect(out.block).not.toContain('[truncated]');
  });
});
