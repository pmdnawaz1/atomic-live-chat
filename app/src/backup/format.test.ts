import { describe, expect, it } from '@jest/globals';
import {
  BackupError,
  backupFileName,
  buildBackup,
  mergeBackupThreads,
  parseBackup,
} from './format';
import type { ChatThread } from '../types';

function thread(id: string, updatedAt: number, title = `Chat ${id}`): ChatThread {
  return {
    id,
    title,
    personaId: 'general',
    modelId: 'lfm2_5_1_2b',
    nodes: {
      [`${id}-u`]: {
        id: `${id}-u`,
        parentId: null,
        childIds: [],
        role: 'user',
        content: 'hello',
        createdAt: 1,
      },
    },
    rootIds: [`${id}-u`],
    activeLeafId: `${id}-u`,
    createdAt: 1,
    updatedAt,
  };
}

describe('backup round trip', () => {
  it('parses what it builds', () => {
    const backup = buildBackup({
      kind: 'all',
      threads: [thread('a', 10)],
      memory: ["I'm vegetarian"],
      settings: { activePersonaId: 'health', appearance: 'dark', searchProviderId: 'brave' },
      now: Date.UTC(2026, 9, 7),
    });
    const { backup: parsed, skippedThreads } = parseBackup(JSON.stringify(backup));
    expect(skippedThreads).toBe(0);
    expect(parsed.threads).toEqual([thread('a', 10)]);
    expect(parsed.memory).toEqual(["I'm vegetarian"]);
    expect(parsed.settings).toEqual({
      activePersonaId: 'health',
      appearance: 'dark',
      searchProviderId: 'brave',
    });
    expect(parsed.exportedAt).toBe('2026-10-07T00:00:00.000Z');
  });

  it('never carries API keys or tokens', () => {
    const text = JSON.stringify(buildBackup({ kind: 'all', threads: [] }));
    expect(text).not.toMatch(/apiKey|token|password/i);
  });

  it('single-chat backups carry no account settings', () => {
    const b = buildBackup({
      kind: 'chat',
      threads: [thread('a', 1)],
      memory: ['x'],
      settings: { appearance: 'dark' },
    });
    expect(b.memory).toEqual([]);
    expect(b.settings).toEqual({});
  });
});

describe('parseBackup rejects bad files', () => {
  it('not JSON', () => {
    expect(() => parseBackup('nope')).toThrow(BackupError);
  });

  it('some other JSON file', () => {
    expect(() => parseBackup('{"hello": 1}')).toThrow(/isn't a Personal Smart AI backup/);
  });

  it('a newer format version', () => {
    expect(() =>
      parseBackup(JSON.stringify({ format: 'personal-smart-ai-backup', version: 99 }))
    ).toThrow(/newer version/);
  });

  it('skips malformed threads instead of importing them', () => {
    const raw = JSON.stringify({
      format: 'personal-smart-ai-backup',
      version: 1,
      threads: [thread('ok', 1), { id: 'bad', title: 5 }, { title: 'no id' }],
      settings: { activePersonaId: 'not-a-persona', appearance: 'neon' },
    });
    const { backup, skippedThreads } = parseBackup(raw);
    expect(backup.threads.map((t) => t.id)).toEqual(['ok']);
    expect(skippedThreads).toBe(2);
    expect(backup.settings).toEqual({});
  });
});

describe('mergeBackupThreads', () => {
  it('adds new chats, updates older ones, never deletes', () => {
    const existing = [thread('keep', 5), thread('old', 1), thread('newer-here', 9)];
    const incoming = [thread('old', 3, 'Renamed'), thread('newer-here', 2), thread('new', 1)];
    const r = mergeBackupThreads(existing, incoming);
    expect(r).toMatchObject({ added: 1, updated: 1, unchanged: 1 });
    const byId = Object.fromEntries(r.threads.map((t) => [t.id, t]));
    expect(Object.keys(byId).sort()).toEqual(['keep', 'new', 'newer-here', 'old']);
    expect(byId['old']!.title).toBe('Renamed');
    expect(byId['newer-here']!.updatedAt).toBe(9);
  });
});

describe('backupFileName', () => {
  it('names full and single-chat backups', () => {
    expect(backupFileName('all', undefined, Date.UTC(2026, 9, 7))).toBe(
      'smart-ai-backup-2026-10-07.json'
    );
    expect(backupFileName('chat', 'Trip plan: Goa & Hampi!')).toBe(
      'smart-ai-chat-trip-plan-goa-hampi.json'
    );
  });
});
