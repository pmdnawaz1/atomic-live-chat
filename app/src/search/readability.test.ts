import { afterEach, describe, expect, it } from '@jest/globals';
import { fetchPageText, stripInvisible } from './readability';

describe('stripInvisible', () => {
  it('removes soft hyphens, letter marks and variation selectors', () => {
    const shy = String.fromCodePoint(0x00ad);
    const alm = String.fromCodePoint(0x061c);
    const vs = String.fromCodePoint(0xfe0f);
    expect(stripInvisible(`a${shy}b${alm}c${vs}d`)).toBe('abcd');
    expect(stripInvisible('plain text 123')).toBe('plain text 123');
  });
});

describe('fetchPageText guards', () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
  });

  function stubFetch(opts: { contentType?: string; contentLength?: string; body?: string }) {
    const headers = {
      get: (name: string) => {
        if (name.toLowerCase() === 'content-type') return opts.contentType ?? null;
        if (name.toLowerCase() === 'content-length') return opts.contentLength ?? null;
        return null;
      },
    };
    global.fetch = (async () => ({
      ok: true,
      status: 200,
      headers,
      text: async () => opts.body ?? '<html><body><p>hello world</p></body></html>',
    })) as unknown as typeof fetch;
  }

  it('refuses non-HTML content instead of loading it as prompt text', async () => {
    stubFetch({ contentType: 'application/pdf' });
    await expect(fetchPageText('https://x.test/doc.pdf')).rejects.toThrow(
      'unsupported content type'
    );
    stubFetch({ contentType: 'image/png' });
    await expect(fetchPageText('https://x.test/img.png')).rejects.toThrow(
      'unsupported content type'
    );
  });

  it('refuses huge pages before reading the body', async () => {
    stubFetch({ contentType: 'text/html; charset=utf-8', contentLength: String(10 * 1024 * 1024) });
    await expect(fetchPageText('https://x.test/huge')).rejects.toThrow('page too large');
  });

  it('reads normal HTML pages, with or without headers', async () => {
    stubFetch({ contentType: 'text/html; charset=utf-8', contentLength: '100' });
    await expect(fetchPageText('https://x.test/page')).resolves.toContain('hello world');
    global.fetch = (async () => ({
      ok: true,
      status: 200,
      text: async () => '<html><body><p>no headers here at all</p></body></html>',
    })) as unknown as typeof fetch;
    await expect(fetchPageText('https://x.test/bare')).resolves.toContain('no headers');
  });
});
