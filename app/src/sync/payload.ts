import type { ChatThread, MessageNode, PersonaId } from '../types';
import { isPersonaId } from '../personas';

/**
 * Pure sync payload builders + merge helpers (unit 4, app side).
 *
 * Everything here is UI- and network-free so it runs under jest. The two
 * hard rules live here:
 *  - device-local data (`apiKeys`, `drafts`/`draftCache`, `downloadedModelIds`,
 *    `hasOnboarded`) is NEVER included in a payload;
 *  - any object containing an `apiKeys` key anywhere is rejected before send.
 */

export class ApiKeysForbiddenError extends Error {
  constructor(where: string) {
    super(`Refusing to sync: forbidden apiKeys key found in ${where}`);
    this.name = 'ApiKeysForbiddenError';
  }
}

/**
 * Deep-scan for a forbidden `apiKeys` key. Throws ApiKeysForbiddenError.
 * Compared case-insensitively to match the server, which rejects any casing
 * with 400 — an exact-case scan here would let odd-cased keys through only
 * to fail the push remotely.
 */
export function assertNoApiKeys(value: unknown, where: string): void {
  const seen = new Set<object>();
  const visit = (v: unknown): void => {
    if (v === null || typeof v !== 'object') return;
    if (seen.has(v as object)) return;
    seen.add(v as object);
    if (Array.isArray(v)) {
      for (const item of v) visit(item);
      return;
    }
    for (const key of Object.keys(v as Record<string, unknown>)) {
      if (key.toLowerCase() === 'apikeys') throw new ApiKeysForbiddenError(where);
      visit((v as Record<string, unknown>)[key]);
    }
  };
  visit(value);
}

export function toISO(ms: number): string {
  return new Date(ms).toISOString();
}

export function toMs(iso: string): number {
  return Date.parse(iso);
}

/** Tombstone map: row id -> ISO deletedAt. Retained client-side for 30 days. */
export type Tombstones = Record<string, string>;

const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function pruneTombstones(tombstones: Tombstones, nowMs: number): Tombstones {
  const next: Tombstones = {};
  for (const [id, deletedAt] of Object.entries(tombstones)) {
    if (nowMs - toMs(deletedAt) < TOMBSTONE_RETENTION_MS) next[id] = deletedAt;
  }
  return next;
}

// ---------------------------------------------------------------------------
// Threads
// ---------------------------------------------------------------------------

export interface ThreadRow {
  id: string;
  payload: Record<string, unknown>;
  updatedAt: string;
  deletedAt: string | null;
}

/** Full-state thread row for push. The thread object itself carries no drafts. */
export function buildThreadRow(thread: ChatThread): ThreadRow {
  const payload: Record<string, unknown> = {
    id: thread.id,
    title: thread.title,
    personaId: thread.personaId,
    modelId: thread.modelId,
    nodes: thread.nodes,
    rootIds: thread.rootIds,
    activeLeafId: thread.activeLeafId,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
  };
  assertNoApiKeys(payload, `thread ${thread.id}`);
  return { id: thread.id, payload, updatedAt: toISO(thread.updatedAt), deletedAt: null };
}

export function buildThreadTombstone(id: string, deletedAtMs: number): ThreadRow {
  return { id, payload: {}, updatedAt: toISO(deletedAtMs), deletedAt: toISO(deletedAtMs) };
}

function isMessageNode(v: unknown): v is MessageNode {
  if (v === null || typeof v !== 'object') return false;
  const n = v as Record<string, unknown>;
  return (
    typeof n['id'] === 'string' &&
    (n['parentId'] === null || typeof n['parentId'] === 'string') &&
    Array.isArray(n['childIds']) &&
    (n['role'] === 'user' || n['role'] === 'assistant') &&
    typeof n['content'] === 'string' &&
    typeof n['createdAt'] === 'number'
  );
}

/** Validate an inbound thread payload (pull or share import). Null = unusable. */
export function parseThreadPayload(payload: unknown): Omit<ChatThread, 'id'> | null {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const p = payload as Record<string, unknown>;
  if (typeof p['title'] !== 'string') return null;
  if (!isPersonaId(p['personaId'])) {
    return null;
  }
  if (typeof p['modelId'] !== 'string') return null;
  if (p['nodes'] === null || typeof p['nodes'] !== 'object' || Array.isArray(p['nodes'])) {
    return null;
  }
  const nodes: Record<string, MessageNode> = {};
  for (const [key, value] of Object.entries(p['nodes'] as Record<string, unknown>)) {
    if (!isMessageNode(value) || value.id !== key) return null;
    nodes[key] = value;
  }
  if (!Array.isArray(p['rootIds']) || !p['rootIds'].every((r) => typeof r === 'string')) {
    return null;
  }
  if (p['activeLeafId'] !== null && typeof p['activeLeafId'] !== 'string') return null;
  if (typeof p['createdAt'] !== 'number' || typeof p['updatedAt'] !== 'number') return null;
  return {
    title: p['title'],
    personaId: p['personaId'] as PersonaId,
    modelId: p['modelId'],
    nodes,
    rootIds: p['rootIds'] as string[],
    activeLeafId: p['activeLeafId'] as string | null,
    createdAt: p['createdAt'],
    updatedAt: p['updatedAt'],
  };
}

export interface ThreadMergeResult {
  /** Remote rows that won LWW and must replace/add locally (full threads). */
  upsert: ChatThread[];
  /** Local thread ids the remote tombstones deleted. */
  deleteIds: string[];
  /** Tombstone ids that a newer remote row resurrected (drop them). */
  resurrected: string[];
}

/**
 * Last-write-wins per thread against the local list.
 * - Remote row newer than local (or unknown locally): upsert, unless our
 *   tombstone is at least as new (tombstone wins).
 * - Remote tombstone at least as new as local: delete locally.
 * - Remote row newer than our tombstone: resurrect (accept remote).
 */
export function mergeThreads(
  local: ChatThread[],
  remote: ThreadRow[],
  tombstones: Tombstones
): ThreadMergeResult {
  const byId = new Map(local.map((t) => [t.id, t]));
  const result: ThreadMergeResult = { upsert: [], deleteIds: [], resurrected: [] };
  for (const row of remote) {
    const remoteMs = toMs(row.updatedAt);
    if (Number.isNaN(remoteMs)) continue;
    const tombstoneMs = row.id in tombstones ? toMs(tombstones[row.id] as string) : NaN;
    const hasTombstone = !Number.isNaN(tombstoneMs);
    const current = byId.get(row.id);
    if (row.deletedAt !== null) {
      const deletedMs = toMs(row.deletedAt);
      if (hasTombstone) continue; // already gone here
      if (!current || Number.isNaN(deletedMs) || deletedMs >= current.updatedAt) {
        result.deleteIds.push(row.id);
      }
      continue;
    }
    const parsed = parseThreadPayload(row.payload);
    if (!parsed) continue;
    if (hasTombstone && tombstoneMs >= remoteMs) continue; // tombstone wins
    if (hasTombstone) result.resurrected.push(row.id); // remote newer: resurrect
    if (!current || remoteMs > current.updatedAt) {
      result.upsert.push({ ...parsed, id: row.id });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface SyncableSettings {
  persona: string;
  model: string;
  provider: string;
}

export interface LocalSettingsInput {
  activePersonaId: string;
  activeModelId: string;
  searchProviderId: string;
  // Device-local fields below are accepted and deliberately dropped.
  apiKeys?: unknown;
  downloadedModelIds?: unknown;
  hasOnboarded?: unknown;
}

/** Only persona/model/provider leave the device. Everything else is dropped. */
export function buildSettingsPayload(local: LocalSettingsInput): SyncableSettings {
  const payload = {
    persona: local.activePersonaId,
    model: local.activeModelId,
    provider: local.searchProviderId,
  };
  assertNoApiKeys(payload, 'settings');
  return payload;
}

/** LWW for settings: strict newer-wins; ties keep local. */
export function mergeSettings(
  localUpdatedAtMs: number,
  local: SyncableSettings,
  remote: { payload: SyncableSettings; updatedAt: string }
): 'local' | 'remote' {
  const remoteMs = toMs(remote.updatedAt);
  if (Number.isNaN(remoteMs)) return 'local';
  return remoteMs > localUpdatedAtMs ? 'remote' : 'local';
}

// ---------------------------------------------------------------------------
// Memory
// ---------------------------------------------------------------------------

export interface MemoryRow {
  id: string;
  content: string;
  pinned: boolean;
  updatedAt: string;
  deletedAt: string | null;
}

/**
 * Stable content-derived id so note rows survive index shifts. 64-bit
 * (cyrb53): the previous 32-bit FNV let two distinct contents share one id,
 * so a tombstone for one note could delete the other.
 */
export function noteIdFor(content: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < content.length; i++) {
    const ch = content.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `mem-${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export interface MemoryRowTimes {
  /** Per-note updatedAt (ISO) recorded when the note was added/edited. */
  updatedAtById?: Record<string, string>;
  /** Per-note deletedAt (ISO) recorded when the note was removed. */
  deletedAtById?: Record<string, string>;
}

/**
 * Build push rows for the current pinned notes. Notes missing from
 * `baselineIds` are new (updatedAt = now); ids in `baselineIds` but no longer
 * present are deletes → tombstone rows.
 *
 * Known rows keep their recorded timestamps from `times`: stamping every row
 * with now on each push would make local notes always beat concurrent remote
 * edits in LWW. Ids without a recorded time fall back to now.
 */
export function buildMemoryRows(
  notes: string[],
  nowMs: number,
  baselineIds: string[],
  times?: MemoryRowTimes
): { rows: MemoryRow[]; tombstoneRows: MemoryRow[] } {
  const now = toISO(nowMs);
  const rows = notes.map((content) => {
    const id = noteIdFor(content);
    return {
      id,
      content,
      pinned: true,
      updatedAt: times?.updatedAtById?.[id] ?? now,
      deletedAt: null,
    };
  });
  assertNoApiKeys(rows, 'memory');
  const present = new Set(rows.map((r) => r.id));
  const tombstoneRows = baselineIds
    .filter((id) => !present.has(id))
    .map((id) => {
      const at = times?.deletedAtById?.[id] ?? now;
      return { id, content: '', pinned: false, updatedAt: at, deletedAt: at };
    });
  return { rows, tombstoneRows };
}

export interface MemoryMergeResult {
  notes: string[];
  resurrected: string[];
}

/**
 * Apply remote memory rows to local pinned notes. Tombstones delete by id;
 * our own tombstones win ties; a strictly newer remote row resurrects.
 */
export function mergeMemory(
  local: string[],
  remote: MemoryRow[],
  tombstones: Tombstones
): MemoryMergeResult {
  const byId = new Map(local.map((content) => [noteIdFor(content), content]));
  const tombstoneIds = new Set(Object.keys(tombstones));
  const resurrected: string[] = [];
  for (const row of remote) {
    const remoteMs = toMs(row.updatedAt);
    if (Number.isNaN(remoteMs)) continue;
    const tombstoneMs = row.id in tombstones ? toMs(tombstones[row.id] as string) : NaN;
    if (row.deletedAt !== null) {
      if (!tombstoneIds.has(row.id)) byId.delete(row.id);
      continue;
    }
    if (!row.content) continue;
    if (!Number.isNaN(tombstoneMs) && tombstoneMs >= remoteMs) continue; // tombstone wins
    if (!Number.isNaN(tombstoneMs)) resurrected.push(row.id);
    byId.set(row.id, row.content);
  }
  return { notes: [...byId.values()], resurrected };
}

// ---------------------------------------------------------------------------
// Share import
// ---------------------------------------------------------------------------

/** Accept a raw token, `/s/<token>` URL, or `/v1/share/<token>` URL. */
export function extractShareToken(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const tokenPattern = /^[A-Za-z0-9_-]{8,128}$/;
  if (tokenPattern.test(trimmed)) return trimmed;
  const match = trimmed.match(/\/(?:s|v1\/share)\/([A-Za-z0-9_-]{8,128})\/?(?:[?#].*)?$/);
  return match ? (match[1] as string) : null;
}

/**
 * Resolve pasted input against its own host: an absolute share URL carries
 * the server that owns the link, so cross-server links must resolve there —
 * not against the currently configured baseUrl. Returns the fallback for raw
 * tokens and relative paths.
 */
export function extractShareBaseUrl(input: string, fallbackBaseUrl: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(
    /^(https?:\/\/[^\s/]+)\/(?:s|v1\/share)\/[A-Za-z0-9_-]{8,128}\/?(?:[?#].*)?$/
  );
  return match?.[1] ? match[1] : fallbackBaseUrl;
}
