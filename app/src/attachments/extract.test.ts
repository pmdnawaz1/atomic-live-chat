import { describe, expect, it } from '@jest/globals';
import {
  classifyAttachment,
  extractAttachmentText,
  MAX_PDF_PAGES,
  type ExtractDeps,
} from './extract';

function fakeDeps(overrides: Partial<ExtractDeps> = {}): ExtractDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    readTextFile: async (uri: string) => {
      calls.push(`read:${uri}`);
      return 'file text';
    },
    renderPdfPages: async (uri: string, maxPages: number) => {
      calls.push(`render:${uri}:${maxPages}`);
      return { pages: [`${uri}#p1`, `${uri}#p2`], totalPages: 2 };
    },
    ocrImage: async (uri: string) => {
      calls.push(`ocr:${uri}`);
      return `text-of(${uri})`;
    },
    ...overrides,
  };
}

describe('classifyAttachment', () => {
  it('routes PDF mime to pdf', () => {
    expect(classifyAttachment('application/pdf', 'doc.pdf')).toBe('pdf');
    expect(classifyAttachment('Application/PDF', 'doc.pdf')).toBe('pdf');
  });

  it('routes image mimes to image', () => {
    expect(classifyAttachment('image/jpeg', 'photo')).toBe('image');
    expect(classifyAttachment('image/png', 'shot')).toBe('image');
  });

  it('routes text mimes to text', () => {
    for (const mime of [
      'text/plain',
      'text/markdown',
      'application/json',
      'application/javascript',
      'application/xml',
    ]) {
      expect(classifyAttachment(mime, 'f')).toBe('text');
    }
  });

  it('falls back to the file extension when mime is missing', () => {
    expect(classifyAttachment(undefined, 'doc.pdf')).toBe('pdf');
    expect(classifyAttachment(null, 'photo.HEIC')).toBe('image');
    expect(classifyAttachment('', 'notes.md')).toBe('text');
  });

  it('refuses anything else', () => {
    expect(classifyAttachment('application/zip', 'a.zip')).toBe('unsupported');
    expect(classifyAttachment('application/octet-stream', 'blob')).toBe('unsupported');
    expect(classifyAttachment(undefined, 'noextension')).toBe('unsupported');
  });
});

describe('extractAttachmentText', () => {
  it('reads text files raw', async () => {
    const deps = fakeDeps();
    const out = await extractAttachmentText('text', 'file:///a.txt', deps);
    expect(out).toEqual({ text: 'file text' });
    expect(deps.calls).toEqual(['read:file:///a.txt']);
  });

  it('OCRs images', async () => {
    const deps = fakeDeps();
    const out = await extractAttachmentText('image', 'file:///p.png', deps);
    expect(out.text).toBe('text-of(file:///p.png)');
    expect(deps.calls).toEqual(['ocr:file:///p.png']);
  });

  it('renders then OCRs every PDF page with markers', async () => {
    const deps = fakeDeps();
    const out = await extractAttachmentText('pdf', 'file:///d.pdf', deps);
    expect(deps.calls[0]).toBe(`render:file:///d.pdf:${MAX_PDF_PAGES}`);
    expect(out.text).toContain('--- page 1 ---');
    expect(out.text).toContain('--- page 2 ---');
    expect(out.note).toBeUndefined();
    expect(out.pageFiles).toEqual(['file:///d.pdf#p1', 'file:///d.pdf#p2']);
  });

  it('notes when a PDF is longer than the page cap', async () => {
    const deps = fakeDeps({
      renderPdfPages: async () => ({ pages: ['p1'], totalPages: 20 }),
    });
    const out = await extractAttachmentText('pdf', 'file:///d.pdf', deps);
    expect(out.note).toBe(' (first 1 of 20 pages)');
  });

  it('skips pages with no text', async () => {
    const deps = fakeDeps({
      ocrImage: async (uri: string) => (uri.endsWith('#p1') ? '  ' : 'words'),
    });
    const out = await extractAttachmentText('pdf', 'file:///d.pdf', deps);
    expect(out.text).not.toContain('page 1');
    expect(out.text).toContain('--- page 2 ---');
  });

  it('returns empty text when nothing is readable', async () => {
    const deps = fakeDeps({ ocrImage: async () => '   ' });
    const out = await extractAttachmentText('image', 'file:///blank.png', deps);
    expect(out.text.trim()).toBe('');
  });
});
