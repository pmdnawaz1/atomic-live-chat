import { describe, expect, it } from '@jest/globals';
import {
  removeThreadFiles,
  deleteFileQuietly,
  persistFileCopy,
  sanitizeFileLabel,
  type FileStore,
} from './files';

function fakeFs(): FileStore & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    documentDirectory: 'file:///doc/',
    makeDirectoryAsync: async (uri: string) => {
      calls.push(`mkdir:${uri}`);
    },
    copyAsync: async ({ from, to }: { from: string; to: string }) => {
      calls.push(`copy:${from}->${to}`);
    },
    deleteAsync: async (uri: string) => {
      calls.push(`delete:${uri}`);
    },
  };
}

describe('sanitizeFileLabel', () => {
  it('strips directories and unsafe characters', () => {
    expect(sanitizeFileLabel('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileLabel('my doc (1).pdf')).toBe('my_doc_1_.pdf');
  });

  it('never returns empty', () => {
    expect(sanitizeFileLabel('')).toBe('file');
    expect(sanitizeFileLabel('///')).toBe('file');
  });
});

describe('persistFileCopy', () => {
  it('ensures the dir and copies the file into it', async () => {
    const fs = fakeFs();
    const to = await persistFileCopy(fs, 'file:///cache/pick.pdf', 'pick.pdf');
    expect(to.startsWith('file:///doc/attachments/')).toBe(true);
    expect(to.endsWith('-pick.pdf')).toBe(true);
    expect(fs.calls[0]).toBe('mkdir:file:///doc/attachments/');
    expect(fs.calls[1]).toBe(`copy:file:///cache/pick.pdf->${to}`);
  });

  it('schemes bare paths for native file APIs', async () => {
    const fs = fakeFs();
    await persistFileCopy(fs, '/data/cache/page.png', 'page.png');
    expect(fs.calls[1]).toMatch(/^copy:file:\/\/\/data\/cache\/page\.png->/);
  });

  it('throws honestly when storage is unavailable', async () => {
    await expect(persistFileCopy({}, 'file:///x', 'x')).rejects.toThrow(
      'File storage is not available'
    );
  });
});

describe('deleteFileQuietly', () => {
  it('deletes and swallows failures', async () => {
    const fs = fakeFs();
    await deleteFileQuietly(fs, 'file:///doc/attachments/a.pdf');
    expect(fs.calls).toEqual(['delete:file:///doc/attachments/a.pdf']);
    await deleteFileQuietly(fs, undefined);
    const failing: FileStore = {
      deleteAsync: async () => {
        throw new Error('gone');
      },
    };
    await expect(deleteFileQuietly(failing, 'file:///x')).resolves.toBeUndefined();
  });
});

it('cleans up unique files and preserves shared and external paths', () => {
  const fs = fakeFs();
  const root = 'file:///doc/attachments/';
  const threads = [
    {
      id: 'a',
      nodes: {
        n: { attachment: { file: root + 'a.pdf', thumb: root + 'shared.jpg' } },
        x: { attachment: { file: root + '../other' } },
      },
    },
    { id: 'b', nodes: { n: { attachment: { file: root + 'shared.jpg' } } } },
  ] as unknown as Parameters<typeof removeThreadFiles>[1];
  removeThreadFiles(fs, threads, 'a');
  expect(fs.calls).toEqual(['delete:' + root + 'a.pdf']);
  removeThreadFiles(fs, threads.slice(1));
  expect(fs.calls).toContain('delete:' + root + 'shared.jpg');
});
