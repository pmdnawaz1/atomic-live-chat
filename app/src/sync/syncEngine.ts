import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { useMemoryStore } from '../store/memoryStore';
import { storage } from '../store/storage';
import type { ChatThread, SearchProviderId } from '../types';
import { isPersonaId } from '../personas';
import { getModelById } from '../models/catalog';
import { addOfflineListener } from '../network/useOffline';
import {
  apiCreateShare,
  apiChangePassword,
  apiDeleteAccount,
  apiListShares,
  apiLogin,
  apiLogout,
  apiPull,
  apiPushMemory,
  apiPushSettings,
  apiPushThreads,
  apiRefresh,
  apiRegister,
  apiResolveShare,
  apiRevokeShare,
  ApiError,
  type PullResult,
  type ShareListItem,
} from './api';
import {
  clearTokens,
  loadTokens,
  saveAccessToken,
  saveRefreshToken,
  saveTokens,
} from './tokenStore';
import { useSessionStore } from './sessionStore';
import { probe, probeFail } from '../logging/probes';
import {
  buildMemoryRows,
  buildSettingsPayload,
  buildThreadRow,
  buildThreadTombstone,
  extractShareBaseUrl,
  extractShareToken,
  mergeMemory,
  mergeSettings,
  mergeThreads,
  noteIdFor,
  parseThreadPayload,
  pruneTombstones,
  toISO,
  toMs,
  type SyncableSettings,
  type Tombstones,
} from './payload';

/**
 * Offline-first sync engine (unit 4, app side).
 *
 * - Tracks dirty rows locally and pushes them when online; queues while
 *   offline and flushes on reconnect / app foreground / store change.
 * - Pulls by `since` cursor and applies last-write-wins merges.
 * - Signed out → the engine idles and the app behaves exactly as today.
 * - Never sends apiKeys: all payloads go through `sync/payload.ts` builders.
 */

// ---------------------------------------------------------------------------
// Sync metadata (additive MMKV key; never touches existing persisted shapes)
// ---------------------------------------------------------------------------

const META_KEY = 'sync.meta.v1';

interface SyncMeta {
  lastPulledAt: string | null;
  settingsUpdatedAtMs: number;
  dirtySettings: boolean;
  dirtyThreadIds: string[];
  dirtyThreadTombstones?: string[];
  threadTombstones: Tombstones;
  memoryTombstones: Tombstones;
  dirtyMemoryTombstones?: string[];
  memoryBaselineIds: string[];
  dirtyMemory: boolean;
  /** Per-note updatedAt (ISO), recorded when the note was added/edited. */
  memoryNoteUpdatedAt: Record<string, string>;
}

function defaultMeta(): SyncMeta {
  return {
    lastPulledAt: null,
    settingsUpdatedAtMs: 0,
    dirtySettings: false,
    dirtyThreadIds: [],
    dirtyThreadTombstones: [],
    threadTombstones: {},
    memoryTombstones: {},
    dirtyMemoryTombstones: [],
    memoryBaselineIds: [],
    dirtyMemory: false,
    memoryNoteUpdatedAt: {},
  };
}

function loadMeta(): SyncMeta {
  try {
    const raw = storage.getString(META_KEY);
    if (!raw) return defaultMeta();
    return { ...defaultMeta(), ...JSON.parse(raw) };
  } catch {
    return defaultMeta();
  }
}

function saveMeta(meta: SyncMeta): void {
  try {
    storage.set(META_KEY, JSON.stringify(meta));
  } catch {
    // Metadata loss only causes extra (idempotent) sync work, never data loss.
  }
}

// ---------------------------------------------------------------------------
// Sync status (in-memory; drives offline/error UI)
// ---------------------------------------------------------------------------

type SyncStatus = 'idle' | 'syncing' | 'ok' | 'offline' | 'error' | 'signed-out';

interface SyncStatusState {
  status: SyncStatus;
  lastSyncedAtMs: number | null;
  lastError: string | null;
}

export const useSyncStore = create<SyncStatusState>(() => ({
  status: 'idle',
  lastSyncedAtMs: null,
  lastError: null,
}));

function setStatus(partial: Partial<SyncStatusState>): void {
  useSyncStore.setState(partial);
}

// ---------------------------------------------------------------------------
// Engine internals
// ---------------------------------------------------------------------------

let started = false;
let inFlight: Promise<string> | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
/** True while pull results are being written to local stores (not user edits). */
let applyingRemote = false;
let unsubscribers: (() => void)[] = [];
let appStateSubscription: { remove(): void } | null = null;
let offlineUnsubscribe: (() => void) | null = null;

function settingsTriple(s: {
  activePersonaId: string;
  activeModelId: string;
  searchProviderId: string;
}): SyncableSettings {
  return { persona: s.activePersonaId, model: s.activeModelId, provider: s.searchProviderId };
}

function triplesEqual(a: SyncableSettings, b: SyncableSettings): boolean {
  return a.persona === b.persona && a.model === b.model && a.provider === b.provider;
}

function scheduleSync(delayMs = 2000): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void syncNow();
  }, delayMs);
}

function subscribeToStores(): void {
  let prevThreads = new Map(useChatStore.getState().threads.map((t) => [t.id, t.updatedAt]));
  let prevSettings = settingsTriple(useSettingsStore.getState());
  let prevMemoryIds = new Set(useMemoryStore.getState().pinnedNotes.map(noteIdFor));

  unsubscribers = [
    useChatStore.subscribe((state) => {
      if (applyingRemote) return;
      const meta = loadMeta();
      let changed = false;
      const next = new Map<string, number>();
      for (const t of state.threads) {
        next.set(t.id, t.updatedAt);
        if (t.id in meta.threadTombstones) {
          // Restored (e.g. a backup re-added a deleted id): presence is the
          // newer local write, so drop the tombstone instead of pushing
          // row+tombstone together.
          delete meta.threadTombstones[t.id];
          meta.dirtyThreadTombstones = (meta.dirtyThreadTombstones ?? []).filter((d) => d !== t.id);
          changed = true;
        }
        if (prevThreads.get(t.id) !== t.updatedAt && !meta.dirtyThreadIds.includes(t.id)) {
          meta.dirtyThreadIds.push(t.id);
          changed = true;
        }
      }
      for (const id of prevThreads.keys()) {
        if (!next.has(id) && !(id in meta.threadTombstones)) {
          meta.threadTombstones[id] = toISO(Date.now());
          const dirtyT = meta.dirtyThreadTombstones ?? [];
          if (!dirtyT.includes(id)) {
            dirtyT.push(id);
            meta.dirtyThreadTombstones = dirtyT;
          }
          meta.dirtyThreadIds = meta.dirtyThreadIds.filter((d) => d !== id);
          changed = true;
        }
      }
      prevThreads = next;
      meta.threadTombstones = pruneTombstones(meta.threadTombstones, Date.now());
      if (changed) {
        saveMeta(meta);
        scheduleSync();
      }
    }),
    useSettingsStore.subscribe((state) => {
      if (applyingRemote) return;
      const triple = settingsTriple(state);
      if (triplesEqual(triple, prevSettings)) return;
      prevSettings = triple;
      const meta = loadMeta();
      meta.settingsUpdatedAtMs = Date.now();
      meta.dirtySettings = true;
      saveMeta(meta);
      scheduleSync();
    }),
    useMemoryStore.subscribe((state) => {
      if (applyingRemote) return;
      const ids = new Set(state.pinnedNotes.map(noteIdFor));
      const meta = loadMeta();
      let changed = false;
      for (const id of prevMemoryIds) {
        if (!ids.has(id) && !(id in meta.memoryTombstones)) {
          meta.memoryTombstones[id] = toISO(Date.now());
          const dirtyM = meta.dirtyMemoryTombstones ?? [];
          if (!dirtyM.includes(id)) {
            dirtyM.push(id);
            meta.dirtyMemoryTombstones = dirtyM;
          }
          changed = true;
        }
      }
      // Restored notes clear their tombstone (newer local write wins).
      // Newly added notes are stamped with the edit time here — not at push
      // time — so they don't always beat concurrent remote edits in LWW.
      const editIso = toISO(Date.now());
      for (const id of ids) {
        if (id in meta.memoryTombstones) delete meta.memoryTombstones[id];
        if (!prevMemoryIds.has(id)) meta.memoryNoteUpdatedAt[id] = editIso;
      }
      for (const id of Object.keys(meta.memoryNoteUpdatedAt)) {
        if (!ids.has(id) && !(id in meta.memoryTombstones)) {
          delete meta.memoryNoteUpdatedAt[id];
        }
      }
      if (!setsEqual(ids, prevMemoryIds)) {
        meta.dirtyMemory = true;
        changed = true;
      }
      prevMemoryIds = ids;
      meta.memoryTombstones = pruneTombstones(meta.memoryTombstones, Date.now());
      if (changed) {
        saveMeta(meta);
        scheduleSync();
      }
    }),
  ];
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

/**
 * One refresh at a time. Refresh tokens rotate and the server treats a second
 * use of the same token as theft (REFRESH_REUSED → whole token family
 * revoked), so two requests that both hit a 401 — a background sync and a
 * share, say — must share a single refresh instead of each spending the token.
 */
let refreshInFlight: Promise<string> | null = null;

function refreshAccessToken(baseUrl: string, refreshToken: string): Promise<string> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const refreshed = await apiRefresh(baseUrl, refreshToken);
        await saveAccessToken(refreshed.accessToken);
        await saveRefreshToken(refreshed.refreshToken);
        return refreshed.accessToken;
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.code === 'INVALID_REFRESH' || err.code === 'REFRESH_REUSED')
        ) {
          await signOutLocally('Your session expired. Sign in again to keep syncing.');
        }
        throw err;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

/** Run `fn` with a valid access token, refreshing once on 401. */
async function withAuth<T>(fn: (accessToken: string) => Promise<T>): Promise<T> {
  const baseUrl = useSessionStore.getState().baseUrl;
  const tokens = await loadTokens();
  if (!tokens) throw new ApiError(401, 'UNAUTHORIZED', 'Not signed in');
  try {
    return await fn(tokens.accessToken);
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
    // Another caller may have refreshed while this request was in flight.
    const latest = await loadTokens();
    if (latest && latest.accessToken !== tokens.accessToken && !refreshInFlight) {
      return fn(latest.accessToken);
    }
    const accessToken = await refreshAccessToken(baseUrl, (latest ?? tokens).refreshToken);
    return fn(accessToken);
  }
}

async function signOutLocally(reason: string | null = null): Promise<void> {
  stopSyncEngine(); // Restarted on next sign-in (login/register call startSyncEngine).
  await clearTokens();
  useSessionStore.getState().signOut();
  // The cursor, baselines, and tombstones belong to the previous account:
  // reusing them after signing into another account would skip that
  // account's older rows. Local data itself is untouched.
  saveMeta(defaultMeta());
  setStatus({ status: 'signed-out', lastError: reason });
}

async function flush(): Promise<string> {
  const session = useSessionStore.getState();
  if (!session.userId) {
    setStatus({ status: 'signed-out' });
    return 'signed-out';
  }
  const baseUrl = session.baseUrl;
  const meta = loadMeta();
  const now = Date.now();
  // Set when a push loses LWW on any row: the winning server row may be
  // older than our cursor (client clock skew), so reconcile with a full pull
  // instead of trusting the incremental cursor to surface it.
  let reconcileFullPull = false;

  try {
    await withAuth(async (accessToken) => {
      // 1. Push dirty settings.
      if (meta.dirtySettings) {
        const s = useSettingsStore.getState();
        const payload = buildSettingsPayload({
          activePersonaId: s.activePersonaId,
          activeModelId: s.activeModelId,
          searchProviderId: s.searchProviderId,
        });
        // Push the edit-time stamp, not flush-time now: a stale offline edit
        // must not beat newer remote settings in LWW.
        const sentMs = meta.settingsUpdatedAtMs > 0 ? meta.settingsUpdatedAtMs : now;
        const res = await apiPushSettings(baseUrl, accessToken, payload, toISO(sentMs));
        const wonMs = toMs(res.updatedAt);
        const winnerMs = Number.isNaN(wonMs) ? sentMs : wonMs;
        if (winnerMs > sentMs) {
          // Lost LWW: the server echoed the winning row. Adopt it now — the
          // pull below would tie on the timestamp and keep stale local.
          applyingRemote = true;
          try {
            applyValidatedRemoteSettings(coerceSyncableSettings(res.payload));
          } finally {
            applyingRemote = false;
          }
        }
        meta.settingsUpdatedAtMs = Math.max(meta.settingsUpdatedAtMs, winnerMs);
        meta.dirtySettings = false;
      }

      // 2. Push dirty threads + tombstones (full-state push of dirty rows).
      const threads = useChatStore.getState().threads;
      const byId = new Map(threads.map((t) => [t.id, t]));
      const dirtyRows = meta.dirtyThreadIds
        .filter((id) => byId.has(id))
        .map((id) => buildThreadRow(byId.get(id) as ChatThread));
      const dirtyTombstoneIds = meta.dirtyThreadTombstones ?? Object.keys(meta.threadTombstones);
      const tombstoneRows = dirtyTombstoneIds
        .filter((id) => id in meta.threadTombstones)
        .map((id) => buildThreadTombstone(id, toMs(meta.threadTombstones[id] as string)));
      if (dirtyRows.length > 0 || tombstoneRows.length > 0) {
        const threadRes = await apiPushThreads(baseUrl, accessToken, [
          ...dirtyRows,
          ...tombstoneRows,
        ]);
        if (threadRes.results.some((r) => !r.applied)) reconcileFullPull = true;
        meta.dirtyThreadIds = [];
        meta.dirtyThreadTombstones = [];
      }

      // 3. Push memory (current rows + tombstone rows).
      const dirtyMemTombstoneIds = meta.dirtyMemoryTombstones ?? Object.keys(meta.memoryTombstones);
      if (meta.dirtyMemory || dirtyMemTombstoneIds.length > 0) {
        const notes = useMemoryStore.getState().pinnedNotes;
        const { rows, tombstoneRows } = buildMemoryRows(notes, now, meta.memoryBaselineIds, {
          updatedAtById: meta.memoryNoteUpdatedAt,
          deletedAtById: meta.memoryTombstones,
        });
        const presentIds = new Set(rows.map((r) => r.id));
        for (const row of rows) {
          // Backfill ids the subscription never stamped (pre-existing notes).
          if (!(row.id in meta.memoryNoteUpdatedAt)) {
            meta.memoryNoteUpdatedAt[row.id] = row.updatedAt;
          }
        }
        for (const id of Object.keys(meta.memoryNoteUpdatedAt)) {
          if (!presentIds.has(id) && !(id in meta.memoryTombstones)) {
            delete meta.memoryNoteUpdatedAt[id];
          }
        }
        const extraTombstones = dirtyMemTombstoneIds
          .filter((id) => id in meta.memoryTombstones && !tombstoneRows.some((r) => r.id === id))
          .map((id) => ({
            id,
            content: '',
            pinned: false,
            updatedAt: meta.memoryTombstones[id] as string,
            deletedAt: meta.memoryTombstones[id] as string,
          }));
        const memRes = await apiPushMemory(baseUrl, accessToken, [
          ...rows,
          ...tombstoneRows,
          ...extraTombstones,
        ]);
        if (memRes.results.some((r) => !r.applied)) reconcileFullPull = true;
        meta.memoryBaselineIds = rows.map((r) => r.id);
        meta.dirtyMemory = false;
        meta.dirtyMemoryTombstones = [];
      }

      // 4. Pull and apply (LWW everywhere, tombstones win ties).
      const pull: PullResult = await apiPull(
        baseUrl,
        accessToken,
        reconcileFullPull ? null : meta.lastPulledAt
      );
      applyPull(pull, meta);
      if (pull.settings) {
        meta.settingsUpdatedAtMs = Math.max(
          meta.settingsUpdatedAtMs,
          toMs(pull.settings.updatedAt)
        );
      }
      meta.lastPulledAt = pull.serverTime;
      saveMeta(meta);
    });

    saveMeta(meta);
    setStatus({ status: 'ok', lastSyncedAtMs: Date.now(), lastError: null });
    return 'ok';
  } catch (err) {
    if (
      err instanceof ApiError &&
      (err.code === 'INVALID_REFRESH' || err.code === 'REFRESH_REUSED')
    ) {
      await signOutLocally('Your session expired. Sign in again to keep syncing.');
      return 'signed-out';
    }
    if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 429) {
      setStatus({ status: 'error', lastError: err.message });
      return 'error';
    }
    // Network failure or 5xx/429: stay queued, retry later.
    setStatus({ status: 'offline', lastError: err instanceof Error ? err.message : 'Sync failed' });
    return 'offline';
  }
}

const KNOWN_PROVIDERS: SearchProviderId[] = ['duckduckgo', 'brave', 'tavily'];

function coerceSyncableSettings(payload: unknown): SyncableSettings {
  const p = (payload !== null && typeof payload === 'object' ? payload : {}) as Record<
    string,
    unknown
  >;
  return {
    persona: typeof p['persona'] === 'string' ? p['persona'] : '',
    model: typeof p['model'] === 'string' ? p['model'] : '',
    provider: typeof p['provider'] === 'string' ? p['provider'] : '',
  };
}

/**
 * Apply a winning remote settings payload field by field. Unknown values are
 * ignored (local kept): in particular only catalog models and this device's
 * custom models activate — a stale/foreign model id must never silently
 * become the active model.
 */
function applyValidatedRemoteSettings(remote: SyncableSettings): void {
  const s = useSettingsStore.getState();
  if (isPersonaId(remote.persona)) {
    s.setActivePersona(remote.persona);
  }
  if (
    remote.model !== '' &&
    (getModelById(remote.model) !== undefined || s.customModels.some((m) => m.id === remote.model))
  ) {
    s.setActiveModel(remote.model);
  }
  if (KNOWN_PROVIDERS.includes(remote.provider as SearchProviderId)) {
    s.setSearchProvider(remote.provider as SearchProviderId);
  }
}

function applyPull(pull: PullResult, meta: SyncMeta): void {
  applyingRemote = true;
  try {
    // Threads.
    const local = useChatStore.getState().threads;
    const merged = mergeThreads(local, pull.threads, meta.threadTombstones);
    for (const id of merged.resurrected) delete meta.threadTombstones[id];
    if (merged.deleteIds.length > 0 || merged.upsert.length > 0) {
      const doomed = new Set(merged.deleteIds);
      const replacements = new Map(merged.upsert.map((t) => [t.id, t]));
      const next: ChatThread[] = [];
      const updatedIds = new Set<string>();

      for (const t of local) {
        if (doomed.has(t.id)) continue;
        if (replacements.has(t.id)) {
          next.push(replacements.get(t.id)!);
          updatedIds.add(t.id);
        } else {
          next.push(t);
        }
      }
      for (const t of merged.upsert) {
        if (!updatedIds.has(t.id)) {
          next.push(t);
        }
      }

      const activeId = useChatStore.getState().activeThreadId;
      useChatStore.setState({
        threads: next,
        activeThreadId: activeId && doomed.has(activeId) ? null : activeId,
      });
    }

    // Settings (remote strictly newer wins).
    if (pull.settings && typeof pull.settings.updatedAt === 'string') {
      const s = useSettingsStore.getState();
      const localPayload = buildSettingsPayload({
        activePersonaId: s.activePersonaId,
        activeModelId: s.activeModelId,
        searchProviderId: s.searchProviderId,
      });
      const remotePayload = coerceSyncableSettings(pull.settings.payload);
      if (
        mergeSettings(meta.settingsUpdatedAtMs, localPayload, {
          payload: remotePayload,
          updatedAt: pull.settings.updatedAt,
        }) === 'remote'
      ) {
        applyValidatedRemoteSettings(remotePayload);
        meta.settingsUpdatedAtMs = toMs(pull.settings.updatedAt);
        meta.dirtySettings = false;
      }
    }

    // Memory.
    const notes = useMemoryStore.getState().pinnedNotes;
    const memMerged = mergeMemory(notes, pull.memoryNotes, meta.memoryTombstones);
    for (const id of memMerged.resurrected) delete meta.memoryTombstones[id];
    if (memMerged.notes.length !== notes.length || memMerged.notes.some((n, i) => n !== notes[i])) {
      useMemoryStore.setState({ pinnedNotes: memMerged.notes });
    }
  } finally {
    applyingRemote = false;
  }
}

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

function startSyncEngine(): void {
  if (started) return;
  started = true;
  subscribeToStores();
  // Seed the memory baseline on first run so pre-existing notes are pushed
  // as new rows (not diffed as already-synced).
  const meta = loadMeta();
  if (meta.memoryBaselineIds.length === 0) {
    const notes = useMemoryStore.getState().pinnedNotes;
    if (notes.length > 0) {
      meta.dirtyMemory = true;
      saveMeta(meta);
    }
  }
  // Baseline ids matching no current note need a push: either notes changed
  // while the engine was stopped (signed-out edits are invisible to the
  // subscription above), or the ids predate the 64-bit note-id change and
  // their stale server rows must be tombstoned before they resurrect.
  const currentIds = new Set(useMemoryStore.getState().pinnedNotes.map(noteIdFor));
  if (meta.memoryBaselineIds.some((id) => !currentIds.has(id))) {
    meta.dirtyMemory = true;
    saveMeta(meta);
  }
  try {
    appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNow();
    });
  } catch {
    appStateSubscription = null;
  }
  try {
    offlineUnsubscribe = addOfflineListener((offline) => {
      if (!offline) void syncNow();
    });
  } catch {
    offlineUnsubscribe = null;
  }
  void syncNow();
}

function stopSyncEngine(): void {
  for (const unsub of unsubscribers) unsub();
  unsubscribers = [];
  appStateSubscription?.remove();
  appStateSubscription = null;
  offlineUnsubscribe?.();
  offlineUnsubscribe = null;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = null;
  started = false;
}

/** Push dirty rows and pull remote state. Safe to call anytime; no-op when signed out. */
export function syncNow(): Promise<string> {
  if (inFlight) return inFlight;
  setStatus({ status: 'syncing' });
  inFlight = flush()
    .then((v) => {
      probe('sync.now');
      return v;
    })
    .catch((e: unknown) => {
      probeFail('sync.now', e);
      throw e;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export function useSyncEngine(): void {
  useEffect(() => {
    startSyncEngine();
  }, []);
}

// ---------------------------------------------------------------------------
// Auth + account (used by AuthScreen / Settings)
// ---------------------------------------------------------------------------

/**
 * Mark the whole local state for push. Register needs it so a second device
 * receives the full state; login needs it because sign-out resets the sync
 * metadata (cursor/tombstones/dirty flags belong to the previous account),
 * so without this, edits made while signed out would never upload.
 */
function markAllDirty(): void {
  const meta = loadMeta();
  meta.dirtySettings = true;
  meta.settingsUpdatedAtMs = Date.now();
  meta.dirtyThreadIds = useChatStore.getState().threads.map((t) => t.id);
  meta.dirtyMemory = true;
  saveMeta(meta);
}

export async function registerWithPassword(email: string, password: string): Promise<void> {
  const baseUrl = useSessionStore.getState().baseUrl;
  try {
    const res = await apiRegister(baseUrl, email.trim().toLowerCase(), password);
    await saveTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    useSessionStore.getState().signIn({ userId: res.user.id, email: res.user.email });
    // Everything local is newer-or-equal: mark for push so the second device
    // receives the full state on its first pull.
    markAllDirty();
    setStatus({ status: 'idle', lastError: null });
    startSyncEngine();
    void syncNow();
    probe('auth.register');
  } catch (e) {
    probeFail('auth.register', e);
    throw e;
  }
}

export async function loginWithPassword(email: string, password: string): Promise<void> {
  const baseUrl = useSessionStore.getState().baseUrl;
  try {
    const res = await apiLogin(baseUrl, email.trim().toLowerCase(), password);
    await saveTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    useSessionStore.getState().signIn({ userId: res.user.id, email: res.user.email });
    markAllDirty();
    setStatus({ status: 'idle', lastError: null });
    startSyncEngine();
    // Flush pushes our rows first (server LWW drops the stale ones) and pulls
    // after; a lost push triggers a full-pull reconcile inside flush.
    await syncNow();
    probe('auth.login');
  } catch (e) {
    probeFail('auth.login', e);
    throw e;
  }
}

export async function logoutEverywhere(): Promise<void> {
  const baseUrl = useSessionStore.getState().baseUrl;
  try {
    const tokens = await loadTokens();
    if (tokens) {
      try {
        await apiLogout(baseUrl, tokens.refreshToken);
      } catch {
        // Best effort: local sign-out still proceeds so a dead server
        // cannot trap the user in a signed-in state.
      }
    }
    await signOutLocally();
    probe('auth.logout');
  } catch (e) {
    probeFail('auth.logout', e);
    throw e;
  }
}

/**
 * Delete the server account (purges all server rows) and sign out locally.
 * Local on-device data stays exactly as it is.
 */
export async function deleteAccountEverywhere(): Promise<string> {
  const baseUrl = useSessionStore.getState().baseUrl;
  try {
    const purgedAt = await withAuth((accessToken) => apiDeleteAccount(baseUrl, accessToken));
    await signOutLocally();
    probe('account.delete');
    return purgedAt;
  } catch (e) {
    probeFail('account.delete', e);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Share + import-from-link (used by chat history UI)
// ---------------------------------------------------------------------------

export async function shareThreadLink(threadId: string): Promise<{ token: string; url: string }> {
  const baseUrl = useSessionStore.getState().baseUrl;
  try {
    const res = await withAuth((accessToken) => apiCreateShare(baseUrl, accessToken, threadId));
    probe('sync.share-create');
    return res;
  } catch (e) {
    probeFail('sync.share-create', e);
    throw e;
  }
}

/**
 * Push local state, then create the share link. Sharing without pushing
 * first fails with NOT_FOUND for threads this device never synced.
 */
export async function shareThreadAfterSync(
  threadId: string
): Promise<{ token: string; url: string }> {
  await syncNow().catch(() => 'offline');
  return shareThreadLink(threadId);
}

export async function revokeShareLink(token: string): Promise<void> {
  const baseUrl = useSessionStore.getState().baseUrl;
  try {
    await withAuth((accessToken) => apiRevokeShare(baseUrl, accessToken, token));
    probe('sync.share-revoke');
  } catch (e) {
    probeFail('sync.share-revoke', e);
    throw e;
  }
}

export async function listShareLinks(): Promise<ShareListItem[]> {
  const baseUrl = useSessionStore.getState().baseUrl;
  return withAuth((accessToken) => apiListShares(baseUrl, accessToken));
}

/**
 * Import a shared thread as a brand-new local thread. The imported copy gets
 * a fresh local id so it syncs as its own row on this account.
 */
export async function importFromLink(input: string): Promise<string> {
  try {
    const token = extractShareToken(input);
    if (!token)
      throw new Error('That does not look like a share link. Paste the full link or token.');
    const baseUrl = extractShareBaseUrl(input, useSessionStore.getState().baseUrl);
    const resolved = await apiResolveShare(baseUrl, token);
    const parsed = parseThreadPayload(resolved.thread);
    if (!parsed) throw new Error('This share link has no readable chat content.');
    const id = useChatStore.getState().importThread(parsed);
    probe('sync.share-import');
    return id;
  } catch (e) {
    probeFail('sync.share-import', e);
    throw e;
  }
}

/**
 * Changes the account password. The server signs out every other device and
 * hands this one a fresh token pair, which replaces the stored tokens.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const baseUrl = useSessionStore.getState().baseUrl;
  try {
    const res = await withAuth((accessToken) =>
      apiChangePassword(baseUrl, accessToken, currentPassword, newPassword)
    );
    await saveTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    probe('auth.password-change');
  } catch (e) {
    probeFail('auth.password-change', e);
    throw e;
  }
}
