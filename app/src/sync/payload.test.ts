import { describe, expect, it } from '@jest/globals';
import type { ChatThread } from '../types';
import {
  ApiKeysForbiddenError,
  assertNoApiKeys,
  buildMemoryRows,
  buildSettingsPayload,
  buildThreadRow,
  buildThreadTombstone,
  extractShareToken,
  mergeMemory,
  mergeSettings,
  mergeThreads,
  noteIdFor,
  parseThreadPayload,
  pruneTombstones,
  toISO,
  toMs,
  type MemoryRow,
  type SyncableSettings,
  type ThreadRow,
} from './payload';

function thread(id: string, updatedAt: number, title = 't'): ChatThread {
  return {
    id,
    title,
    personaId: 'general',
    modelId: 'lfm2_5_1_2b',
    nodes: {},
    rootIds: [],
    activeLeafId: null,
    createdAt: updatedAt,
    updatedAt,
  };
}

describe('apiKeys exclusion', () => {
  it('rejects a nested apiKeys key anywhere in a payload', () => {
    expect(() => assertNoApiKeys({ a: [{ b: { apiKeys: {} } }] }, 'test')).toThrow(
      ApiKeysForbiddenError
    );
  });

  it('rejects a top-level apiKeys key', () => {
    expect(() => assertNoApiKeys({ apiKeys: { brave: 'secret' } }, 'test')).toThrow(
      /forbidden apiKeys/
    );
  });

  it('accepts clean thread rows', () => {
    const row = buildThreadRow(thread('t1', 1000));
    expect(row.id).toBe('t1');
    expect(row.updatedAt).toBe(toISO(1000));
    expect(row.payload).not.toHaveProperty('apiKeys');
  });

  it('drops device-local settings fields instead of sending them', () => {
    const payload: SyncableSettings = buildSettingsPayload({
      activePersonaId: 'general',
      activeModelId: 'm',
      searchProviderId: 'duckduckgo',
      apiKeys: { brave: 'secret' },
      downloadedModelIds: ['m'],
      hasOnboarded: true,
    } as unknown as Parameters<typeof buildSettingsPayload>[0]);
    expect(payload).toEqual({ persona: 'general', model: 'm', provider: 'duckduckgo' });
    expect(payload).not.toHaveProperty('apiKeys');
  });

  it('handles cyclic structures without hanging', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(() => assertNoApiKeys(cyclic, 'test')).not.toThrow();
  });
});

describe('thread cursor merge (LWW)', () => {
  it('applies a newer remote row', () => {
    const local = [thread('t1', 1000)];
    const remote: ThreadRow[] = [
      {
        id: 't1',
        payload: { ...buildThreadRow(thread('t1', 2000, 'new')).payload },
        updatedAt: toISO(2000),
        deletedAt: null,
      },
    ];
    const merged = mergeThreads(local, remote, {});
    expect(merged.upsert.map((t) => t.title)).toEqual(['new']);
    expect(merged.deleteIds).toEqual([]);
  });

  it('ignores a stale remote row', () => {
    const local = [thread('t1', 3000)];
    const remote: ThreadRow[] = [
      {
        id: 't1',
        payload: { ...buildThreadRow(thread('t1', 1000, 'stale')).payload },
        updatedAt: toISO(1000),
        deletedAt: null,
      },
    ];
    const merged = mergeThreads(local, remote, {});
    expect(merged.upsert).toEqual([]);
  });

  it('upserts unknown remote threads', () => {
    const merged = mergeThreads([], [buildThreadRow(thread('t9', 500))], {});
    expect(merged.upsert.map((t) => t.id)).toEqual(['t9']);
  });

  it('applies remote tombstones as deletes', () => {
    const local = [thread('t1', 1000)];
    const tombstone = buildThreadTombstone('t1', 2000);
    const merged = mergeThreads(local, [tombstone], {});
    expect(merged.deleteIds).toEqual(['t1']);
    expect(merged.upsert).toEqual([]);
  });

  it('tombstone wins over an older-or-equal remote row (stays deleted)', () => {
    const tombstones = { t1: toISO(2000) };
    const remote: ThreadRow[] = [
      {
        id: 't1',
        payload: { ...buildThreadRow(thread('t1', 2000, 'zombie')).payload },
        updatedAt: toISO(2000),
        deletedAt: null,
      },
    ];
    const merged = mergeThreads([], remote, tombstones);
    expect(merged.upsert).toEqual([]);
    expect(merged.resurrected).toEqual([]);
  });

  it('a strictly newer remote row resurrects a tombstoned thread', () => {
    const tombstones = { t1: toISO(2000) };
    const remote: ThreadRow[] = [
      {
        id: 't1',
        payload: { ...buildThreadRow(thread('t1', 3000, 'back')).payload },
        updatedAt: toISO(3000),
        deletedAt: null,
      },
    ];
    const merged = mergeThreads([], remote, tombstones);
    expect(merged.upsert.map((t) => t.title)).toEqual(['back']);
    expect(merged.resurrected).toEqual(['t1']);
  });

  it('prunes tombstones older than 30 days', () => {
    const now = Date.parse('2026-09-23T00:00:00.000Z');
    const pruned = pruneTombstones(
      { old: '2026-08-01T00:00:00.000Z', fresh: '2026-09-20T00:00:00.000Z' },
      now
    );
    expect(pruned).toEqual({ fresh: '2026-09-20T00:00:00.000Z' });
  });
});

describe('settings merge', () => {
  it('remote wins when strictly newer', () => {
    const local: SyncableSettings = { persona: 'general', model: 'a', provider: 'duckduckgo' };
    expect(
      mergeSettings(1000, local, {
        payload: { persona: 'health', model: 'a', provider: 'duckduckgo' },
        updatedAt: toISO(2000),
      })
    ).toBe('remote');
  });

  it('ties and stale remotes keep local', () => {
    const local: SyncableSettings = { persona: 'general', model: 'a', provider: 'duckduckgo' };
    expect(
      mergeSettings(2000, local, {
        payload: { persona: 'health', model: 'a', provider: 'duckduckgo' },
        updatedAt: toISO(2000),
      })
    ).toBe('local');
    expect(
      mergeSettings(3000, local, {
        payload: { persona: 'health', model: 'a', provider: 'duckduckgo' },
        updatedAt: toISO(1000),
      })
    ).toBe('local');
  });
});

describe('memory merge', () => {
  it('adds unknown remote notes and applies remote tombstones', () => {
    const now = toISO(2000);
    const remote: MemoryRow[] = [
      {
        id: noteIdFor('remote fact'),
        content: 'remote fact',
        pinned: true,
        updatedAt: now,
        deletedAt: null,
      },
      { id: noteIdFor('gone'), content: '', pinned: false, updatedAt: now, deletedAt: now },
    ];
    const merged = mergeMemory(['local fact', 'gone'], remote, {});
    expect(merged.notes.sort()).toEqual(['local fact', 'remote fact']);
  });

  it('local tombstone wins ties against a zombie note', () => {
    const remote: MemoryRow[] = [
      {
        id: noteIdFor('deleted'),
        content: 'deleted',
        pinned: true,
        updatedAt: toISO(2000),
        deletedAt: null,
      },
    ];
    const merged = mergeMemory([], remote, { [noteIdFor('deleted')]: toISO(2000) });
    expect(merged.notes).toEqual([]);
  });
});

describe('memory push rows', () => {
  it('emits tombstone rows for notes missing from the baseline', () => {
    const notes = ['kept'];
    const baseline = [noteIdFor('kept'), noteIdFor('removed')];
    const { rows, tombstoneRows } = buildMemoryRows(notes, 1000, baseline);
    expect(rows.map((r) => r.content)).toEqual(['kept']);
    expect(tombstoneRows.map((r) => r.id)).toEqual([noteIdFor('removed')]);
    expect(tombstoneRows[0]?.deletedAt).toBe(toISO(1000));
  });
});

describe('share token parsing', () => {
  it('accepts raw tokens, /s/ URLs, and /v1/share/ URLs', () => {
    expect(extractShareToken('abcDEF12-_')).toBe('abcDEF12-_');
    expect(extractShareToken('https://example.com/s/abcDEF12-_')).toBe('abcDEF12-_');
    expect(extractShareToken('http://host:3000/v1/share/abcDEF12-_?x=1')).toBe('abcDEF12-_');
  });

  it('rejects blanks and non-token strings', () => {
    expect(extractShareToken('   ')).toBeNull();
    expect(extractShareToken('not a link!!')).toBeNull();
    expect(extractShareToken('https://example.com/other/abcDEF12-_')).toBeNull();
  });
});

describe('thread payload validation', () => {
  it('rejects malformed inbound threads', () => {
    expect(parseThreadPayload(null)).toBeNull();
    expect(parseThreadPayload({ title: 'x' })).toBeNull();
    expect(
      parseThreadPayload({
        title: 'x',
        personaId: 'nope',
        modelId: 'm',
        nodes: {},
        rootIds: [],
        activeLeafId: null,
        createdAt: 0,
        updatedAt: 0,
      })
    ).toBeNull();
  });

  it('accepts a well-formed thread payload', () => {
    const parsed = parseThreadPayload({
      title: 'x',
      personaId: 'general',
      modelId: 'm',
      nodes: {},
      rootIds: [],
      activeLeafId: null,
      createdAt: 1,
      updatedAt: 2,
    });
    expect(parsed?.title).toBe('x');
  });

  it('toMs returns NaN for garbage timestamps', () => {
    expect(Number.isNaN(toMs('not-a-date'))).toBe(true);
  });
});
