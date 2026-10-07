/**
 * Local backup file format: everything the app holds, as one JSON file the
 * user saves wherever they like (Downloads, a USB drive, their own cloud) and
 * can load back on any phone, signed in or not.
 *
 * Deliberately NOT included: search-provider API keys (secrets; re-enter them)
 * and sign-in tokens (device-bound).
 *
 * Pure module (no React Native imports) so it's unit-tested directly.
 */
import { parseThreadPayload } from '../sync/payload';
import type { ChatThread, PersonaId, SearchProviderId } from '../types';

export const BACKUP_FORMAT = 'personal-smart-ai-backup';
export const BACKUP_VERSION = 1;

export interface BackupSettings {
  activePersonaId?: PersonaId;
  activeModelId?: string;
  searchProviderId?: SearchProviderId;
  appearance?: 'system' | 'light' | 'dark';
}

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  /** "all" = full account backup, "chat" = a single conversation. */
  kind: 'all' | 'chat';
  threads: ChatThread[];
  memory: string[];
  settings: BackupSettings;
}

export function buildBackup(input: {
  kind: 'all' | 'chat';
  threads: ChatThread[];
  memory?: string[];
  settings?: BackupSettings;
  now?: number;
}): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date(input.now ?? Date.now()).toISOString(),
    kind: input.kind,
    threads: input.threads,
    memory: input.kind === 'all' ? (input.memory ?? []) : [],
    settings: input.kind === 'all' ? (input.settings ?? {}) : {},
  };
}

export class BackupError extends Error {}

const PERSONAS: PersonaId[] = ['general', 'health', 'psychological', 'philosophy', 'grammar'];
const PROVIDERS: SearchProviderId[] = ['duckduckgo', 'brave', 'tavily'];

/**
 * Validates an untrusted file. Every thread goes through the same strict
 * validator sync uses; a malformed thread is skipped (and counted), never
 * allowed to corrupt the store.
 */
export function parseBackup(raw: string): { backup: Backup; skippedThreads: number } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new BackupError("This file isn't valid JSON.");
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new BackupError("This isn't a Personal Smart AI backup file.");
  }
  const d = data as Record<string, unknown>;
  if (d['format'] !== BACKUP_FORMAT) {
    throw new BackupError("This isn't a Personal Smart AI backup file.");
  }
  if (typeof d['version'] !== 'number' || d['version'] > BACKUP_VERSION) {
    throw new BackupError('This backup was made by a newer version of the app. Update the app to load it.');
  }

  const threads: ChatThread[] = [];
  let skippedThreads = 0;
  for (const t of Array.isArray(d['threads']) ? d['threads'] : []) {
    const id = t && typeof t === 'object' ? (t as Record<string, unknown>)['id'] : undefined;
    const parsed = typeof id === 'string' && id ? parseThreadPayload(t) : null;
    if (parsed && typeof id === 'string') threads.push({ ...parsed, id });
    else skippedThreads += 1;
  }

  const memory = (Array.isArray(d['memory']) ? d['memory'] : [])
    .filter((m): m is string => typeof m === 'string')
    .map((m) => m.trim())
    .filter(Boolean);

  const s = (d['settings'] && typeof d['settings'] === 'object' ? d['settings'] : {}) as Record<
    string,
    unknown
  >;
  const settings: BackupSettings = {};
  if (PERSONAS.includes(s['activePersonaId'] as PersonaId)) {
    settings.activePersonaId = s['activePersonaId'] as PersonaId;
  }
  if (typeof s['activeModelId'] === 'string') settings.activeModelId = s['activeModelId'];
  if (PROVIDERS.includes(s['searchProviderId'] as SearchProviderId)) {
    settings.searchProviderId = s['searchProviderId'] as SearchProviderId;
  }
  if (s['appearance'] === 'system' || s['appearance'] === 'light' || s['appearance'] === 'dark') {
    settings.appearance = s['appearance'];
  }

  return {
    backup: {
      format: BACKUP_FORMAT,
      version: d['version'],
      exportedAt: typeof d['exportedAt'] === 'string' ? d['exportedAt'] : '',
      kind: d['kind'] === 'chat' ? 'chat' : 'all',
      threads,
      memory,
      settings,
    },
    skippedThreads,
  };
}

/**
 * Merges imported threads into the existing ones. Same id: the newer copy
 * (by updatedAt) wins. New ids are added. Nothing existing is ever deleted —
 * loading a backup can only add or update.
 */
export function mergeBackupThreads(
  existing: ChatThread[],
  incoming: ChatThread[]
): { threads: ChatThread[]; added: number; updated: number; unchanged: number } {
  const byId = new Map(existing.map((t) => [t.id, t]));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const t of incoming) {
    const mine = byId.get(t.id);
    if (!mine) {
      byId.set(t.id, t);
      added += 1;
    } else if (t.updatedAt > mine.updatedAt) {
      byId.set(t.id, t);
      updated += 1;
    } else {
      unchanged += 1;
    }
  }
  return { threads: [...byId.values()], added, updated, unchanged };
}

/** File name like `smart-ai-backup-2026-10-07.json` / `smart-ai-chat-trip-plan.json`. */
export function backupFileName(kind: 'all' | 'chat', title?: string, now = Date.now()): string {
  if (kind === 'chat') {
    const slug =
      (title ?? 'chat')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'chat';
    return `smart-ai-chat-${slug}.json`;
  }
  return `smart-ai-backup-${new Date(now).toISOString().slice(0, 10)}.json`;
}
