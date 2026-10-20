// Persistence boundary for unit 3 (sync + share).
//
// Sync rule, everywhere: per-row updatedAt cursors + tombstones,
// last-write-wins per row, deletes retained as tombstones for 30 days.
// Route tests run DB-free against the Memory* stores; production uses Pg*.
import { randomBytes } from "node:crypto";
import { Pool } from "pg";

const TOMBSTONE_RETENTION_MS = 30 * 24 * 3_600_000;

export interface SettingsRow {
  payload: Record<string, unknown>;
  updatedAtMs: number;
}

export interface ThreadRow {
  id: string;
  payload: Record<string, unknown>;
  updatedAtMs: number;
  deletedAtMs: number | null;
}

export interface MemoryRow {
  id: string;
  content: string;
  pinned: boolean;
  updatedAtMs: number;
  deletedAtMs: number | null;
}

export interface ShareRow {
  token: string;
  userId: string;
  threadId: string | null;
  snapshotMd: string;
  snapshotJson: unknown;
  createdAtMs: number;
  revokedAtMs: number | null;
  expiresAtMs: number | null;
}

export interface PutResult<T> {
  applied: boolean;
  row: T;
}

export interface SyncStore {
  getSettings(userId: string): Promise<SettingsRow | null>;
  putSettings(
    userId: string,
    payload: Record<string, unknown>,
    updatedAtMs: number,
  ): Promise<PutResult<SettingsRow>>;
  getThread(userId: string, id: string): Promise<ThreadRow | null>;
  putThread(
    userId: string,
    id: string,
    payload: Record<string, unknown>,
    updatedAtMs: number,
    deletedAtMs: number | null,
  ): Promise<PutResult<ThreadRow>>;
  listThreads(
    userId: string,
    sinceMs: number | null,
    nowMs: number,
  ): Promise<ThreadRow[]>;
  putMemory(
    userId: string,
    id: string,
    content: string,
    pinned: boolean,
    updatedAtMs: number,
    deletedAtMs: number | null,
  ): Promise<PutResult<MemoryRow>>;
  listMemory(
    userId: string,
    sinceMs: number | null,
    nowMs: number,
  ): Promise<MemoryRow[]>;
}

export interface ShareStore {
  createShare(
    userId: string,
    threadId: string,
    snapshotMd: string,
    snapshotJson: unknown,
  ): Promise<ShareRow>;
  findShareByToken(token: string): Promise<ShareRow | null>;
  // Live (non-revoked, non-expired) shares owned by the user, newest first.
  listShares(userId: string): Promise<ShareRow[]>;
  // Revokes an owned token. Returns null when the token is unknown or is
  // owned by a different user (callers map both to SHARE_NOT_FOUND).
  revokeShare(token: string, userId: string): Promise<ShareRow | null>;
}

function tombstoneVisible(deletedAtMs: number | null, nowMs: number): boolean {
  return deletedAtMs === null || nowMs - deletedAtMs <= TOMBSTONE_RETENTION_MS;
}

function newShareToken(): string {
  return randomBytes(24).toString("base64url");
}

// ---------------------------------------------------------------------------
// In-memory stores (route tests)
// ---------------------------------------------------------------------------

export class MemorySyncStore implements SyncStore {
  private readonly settings = new Map<string, SettingsRow>();
  private readonly threads = new Map<string, Map<string, ThreadRow>>();
  private readonly memory = new Map<string, Map<string, MemoryRow>>();

  async getSettings(userId: string): Promise<SettingsRow | null> {
    return this.settings.get(userId) ?? null;
  }

  async putSettings(
    userId: string,
    payload: Record<string, unknown>,
    updatedAtMs: number,
  ): Promise<PutResult<SettingsRow>> {
    const existing = this.settings.get(userId);
    if (existing !== undefined && existing.updatedAtMs > updatedAtMs) {
      return { applied: false, row: existing };
    }
    const row: SettingsRow = { payload, updatedAtMs };
    this.settings.set(userId, row);
    return { applied: true, row };
  }

  async getThread(userId: string, id: string): Promise<ThreadRow | null> {
    return this.threads.get(userId)?.get(id) ?? null;
  }

  async putThread(
    userId: string,
    id: string,
    payload: Record<string, unknown>,
    updatedAtMs: number,
    deletedAtMs: number | null,
  ): Promise<PutResult<ThreadRow>> {
    let byId = this.threads.get(userId);
    if (byId === undefined) {
      byId = new Map();
      this.threads.set(userId, byId);
    }
    const existing = byId.get(id);
    if (existing !== undefined && existing.updatedAtMs > updatedAtMs) {
      return { applied: false, row: existing };
    }
    const row: ThreadRow = { id, payload, updatedAtMs, deletedAtMs };
    byId.set(id, row);
    return { applied: true, row };
  }

  async listThreads(
    userId: string,
    sinceMs: number | null,
    nowMs: number,
  ): Promise<ThreadRow[]> {
    const byId = this.threads.get(userId);
    if (byId === undefined) {
      return [];
    }
    const out: ThreadRow[] = [];
    for (const row of byId.values()) {
      if (sinceMs !== null && row.updatedAtMs <= sinceMs) {
        continue;
      }
      if (!tombstoneVisible(row.deletedAtMs, nowMs)) {
        continue;
      }
      out.push(row);
    }
    out.sort((a, b) => a.updatedAtMs - b.updatedAtMs);
    return out;
  }

  async putMemory(
    userId: string,
    id: string,
    content: string,
    pinned: boolean,
    updatedAtMs: number,
    deletedAtMs: number | null,
  ): Promise<PutResult<MemoryRow>> {
    let byId = this.memory.get(userId);
    if (byId === undefined) {
      byId = new Map();
      this.memory.set(userId, byId);
    }
    const existing = byId.get(id);
    if (existing !== undefined && existing.updatedAtMs > updatedAtMs) {
      return { applied: false, row: existing };
    }
    const row: MemoryRow = { id, content, pinned, updatedAtMs, deletedAtMs };
    byId.set(id, row);
    return { applied: true, row };
  }

  async listMemory(
    userId: string,
    sinceMs: number | null,
    nowMs: number,
  ): Promise<MemoryRow[]> {
    const byId = this.memory.get(userId);
    if (byId === undefined) {
      return [];
    }
    const out: MemoryRow[] = [];
    for (const row of byId.values()) {
      if (sinceMs !== null && row.updatedAtMs <= sinceMs) {
        continue;
      }
      if (!tombstoneVisible(row.deletedAtMs, nowMs)) {
        continue;
      }
      out.push(row);
    }
    out.sort((a, b) => a.updatedAtMs - b.updatedAtMs);
    return out;
  }
}

export class MemoryShareStore implements ShareStore {
  private readonly byToken = new Map<string, ShareRow>();

  async createShare(
    userId: string,
    threadId: string,
    snapshotMd: string,
    snapshotJson: unknown,
  ): Promise<ShareRow> {
    const row: ShareRow = {
      token: newShareToken(),
      userId,
      threadId,
      snapshotMd,
      snapshotJson,
      createdAtMs: Date.now(),
      revokedAtMs: null,
      expiresAtMs: null,
    };
    this.byToken.set(row.token, row);
    return row;
  }

  async findShareByToken(token: string): Promise<ShareRow | null> {
    return this.byToken.get(token) ?? null;
  }

  async listShares(userId: string): Promise<ShareRow[]> {
    const now = Date.now();
    const out: ShareRow[] = [];
    for (const row of this.byToken.values()) {
      if (row.userId !== userId || row.revokedAtMs !== null) {
        continue;
      }
      if (row.expiresAtMs !== null && row.expiresAtMs <= now) {
        continue;
      }
      out.push(row);
    }
    out.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return out;
  }

  async revokeShare(token: string, userId: string): Promise<ShareRow | null> {
    const row = this.byToken.get(token);
    if (row === undefined || row.userId !== userId) {
      return null;
    }
    if (row.revokedAtMs === null) {
      row.revokedAtMs = Date.now();
    }
    return row;
  }
}

// ---------------------------------------------------------------------------
// Postgres stores (production)
// ---------------------------------------------------------------------------

interface SettingsDbRow {
  payload: Record<string, unknown>;
  updated_at: Date;
}

interface ThreadDbRow {
  id: string;
  payload: Record<string, unknown>;
  updated_at: Date;
  deleted_at: Date | null;
}

interface MemoryDbRow {
  id: string;
  content: string;
  pinned: boolean;
  updated_at: Date;
  deleted_at: Date | null;
}

interface ShareDbRow {
  token: string;
  user_id: string;
  thread_id: string | null;
  snapshot_md: string;
  snapshot_json: unknown;
  created_at: Date;
  revoked_at: Date | null;
  expires_at: Date | null;
}

function toShare(row: ShareDbRow): ShareRow {
  return {
    token: row.token,
    userId: row.user_id,
    threadId: row.thread_id,
    snapshotMd: row.snapshot_md,
    snapshotJson: row.snapshot_json,
    createdAtMs: row.created_at.getTime(),
    revokedAtMs: row.revoked_at === null ? null : row.revoked_at.getTime(),
    expiresAtMs: row.expires_at === null ? null : row.expires_at.getTime(),
  };
}

export class PgSyncStore implements SyncStore {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    // Lazy: the pool only connects on first query.
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async getSettings(userId: string): Promise<SettingsRow | null> {
    const res = await this.pool.query<SettingsDbRow>(
      `SELECT payload, updated_at FROM sync_settings WHERE user_id = $1`,
      [userId],
    );
    const row = res.rows[0];
    if (row === undefined) {
      return null;
    }
    return { payload: row.payload, updatedAtMs: row.updated_at.getTime() };
  }

  async putSettings(
    userId: string,
    payload: Record<string, unknown>,
    updatedAtMs: number,
  ): Promise<PutResult<SettingsRow>> {
    const existing = await this.getSettings(userId);
    if (existing !== null && existing.updatedAtMs > updatedAtMs) {
      return { applied: false, row: existing };
    }
    const res = await this.pool.query<SettingsDbRow>(
      `INSERT INTO sync_settings (user_id, payload, updated_at)
       VALUES ($1, $2, to_timestamp($3 / 1000.0))
       ON CONFLICT (user_id) DO UPDATE
         SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at
       RETURNING payload, updated_at`,
      [userId, JSON.stringify(payload), updatedAtMs],
    );
    const row = res.rows[0];
    if (row === undefined) {
      throw new Error("failed to store settings");
    }
    return {
      applied: true,
      row: { payload: row.payload, updatedAtMs: row.updated_at.getTime() },
    };
  }

  async getThread(userId: string, id: string): Promise<ThreadRow | null> {
    const res = await this.pool.query<ThreadDbRow>(
      `SELECT id, payload, updated_at, deleted_at FROM threads
       WHERE user_id = $1 AND id = $2`,
      [userId, id],
    );
    const row = res.rows[0];
    if (row === undefined) {
      return null;
    }
    return {
      id: row.id,
      payload: row.payload,
      updatedAtMs: row.updated_at.getTime(),
      deletedAtMs: row.deleted_at === null ? null : row.deleted_at.getTime(),
    };
  }

  async putThread(
    userId: string,
    id: string,
    payload: Record<string, unknown>,
    updatedAtMs: number,
    deletedAtMs: number | null,
  ): Promise<PutResult<ThreadRow>> {
    const existing = await this.getThread(userId, id);
    if (existing !== null && existing.updatedAtMs > updatedAtMs) {
      return { applied: false, row: existing };
    }
    const deletedParam =
      deletedAtMs === null ? null : new Date(deletedAtMs).toISOString();
    const res = await this.pool.query<ThreadDbRow>(
      `INSERT INTO threads (user_id, id, payload, updated_at, deleted_at)
       VALUES ($1, $2, $3, to_timestamp($4 / 1000.0),
               CASE WHEN $5::timestamptz IS NULL THEN NULL ELSE $5::timestamptz END)
       ON CONFLICT (user_id, id) DO UPDATE
         SET payload = EXCLUDED.payload,
             updated_at = EXCLUDED.updated_at,
             deleted_at = EXCLUDED.deleted_at
       RETURNING id, payload, updated_at, deleted_at`,
      [userId, id, JSON.stringify(payload), updatedAtMs, deletedParam],
    );
    const row = res.rows[0];
    if (row === undefined) {
      throw new Error("failed to store thread");
    }
    return {
      applied: true,
      row: {
        id: row.id,
        payload: row.payload,
        updatedAtMs: row.updated_at.getTime(),
        deletedAtMs: row.deleted_at === null ? null : row.deleted_at.getTime(),
      },
    };
  }

  async listThreads(
    userId: string,
    sinceMs: number | null,
    _nowMs: number,
  ): Promise<ThreadRow[]> {
    const since =
      sinceMs === null
        ? new Date(0).toISOString()
        : new Date(sinceMs).toISOString();
    const res = await this.pool.query<ThreadDbRow>(
      `SELECT id, payload, updated_at, deleted_at FROM threads
       WHERE user_id = $1
         AND updated_at > $2::timestamptz
         AND (deleted_at IS NULL OR deleted_at > now() - interval '30 days')
       ORDER BY updated_at ASC`,
      [userId, since],
    );
    return res.rows.map((row) => ({
      id: row.id,
      payload: row.payload,
      updatedAtMs: row.updated_at.getTime(),
      deletedAtMs: row.deleted_at === null ? null : row.deleted_at.getTime(),
    }));
  }

  async putMemory(
    userId: string,
    id: string,
    content: string,
    pinned: boolean,
    updatedAtMs: number,
    deletedAtMs: number | null,
  ): Promise<PutResult<MemoryRow>> {
    const existingRes = await this.pool.query<MemoryDbRow>(
      `SELECT id, content, pinned, updated_at, deleted_at FROM memory_notes
       WHERE user_id = $1 AND id = $2`,
      [userId, id],
    );
    const existing = existingRes.rows[0];
    if (existing !== undefined && existing.updated_at.getTime() > updatedAtMs) {
      return {
        applied: false,
        row: {
          id: existing.id,
          content: existing.content,
          pinned: existing.pinned,
          updatedAtMs: existing.updated_at.getTime(),
          deletedAtMs:
            existing.deleted_at === null ? null : existing.deleted_at.getTime(),
        },
      };
    }
    const deletedParam =
      deletedAtMs === null ? null : new Date(deletedAtMs).toISOString();
    const res = await this.pool.query<MemoryDbRow>(
      `INSERT INTO memory_notes (id, user_id, content, pinned, updated_at, deleted_at)
       VALUES ($1, $2, $3, $4, to_timestamp($5 / 1000.0),
               CASE WHEN $6::timestamptz IS NULL THEN NULL ELSE $6::timestamptz END)
       ON CONFLICT (user_id, id) DO UPDATE
         SET content = EXCLUDED.content,
             pinned = EXCLUDED.pinned,
             updated_at = EXCLUDED.updated_at,
             deleted_at = EXCLUDED.deleted_at
       RETURNING id, content, pinned, updated_at, deleted_at`,
      [id, userId, content, pinned, updatedAtMs, deletedParam],
    );
    const row = res.rows[0];
    if (row === undefined) {
      throw new Error("failed to store memory note");
    }
    return {
      applied: true,
      row: {
        id: row.id,
        content: row.content,
        pinned: row.pinned,
        updatedAtMs: row.updated_at.getTime(),
        deletedAtMs: row.deleted_at === null ? null : row.deleted_at.getTime(),
      },
    };
  }

  async listMemory(
    userId: string,
    sinceMs: number | null,
    _nowMs: number,
  ): Promise<MemoryRow[]> {
    const since =
      sinceMs === null
        ? new Date(0).toISOString()
        : new Date(sinceMs).toISOString();
    const res = await this.pool.query<MemoryDbRow>(
      `SELECT id, content, pinned, updated_at, deleted_at FROM memory_notes
       WHERE user_id = $1
         AND updated_at > $2::timestamptz
         AND (deleted_at IS NULL OR deleted_at > now() - interval '30 days')
       ORDER BY updated_at ASC`,
      [userId, since],
    );
    return res.rows.map((row) => ({
      id: row.id,
      content: row.content,
      pinned: row.pinned,
      updatedAtMs: row.updated_at.getTime(),
      deletedAtMs: row.deleted_at === null ? null : row.deleted_at.getTime(),
    }));
  }
}

export class PgShareStore implements ShareStore {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    // Lazy: the pool only connects on first query.
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async createShare(
    userId: string,
    threadId: string,
    snapshotMd: string,
    snapshotJson: unknown,
  ): Promise<ShareRow> {
    const token = newShareToken();
    const res = await this.pool.query<ShareDbRow>(
      `INSERT INTO share_links (user_id, token, thread_id, snapshot_md, snapshot_json)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING token, user_id, thread_id, snapshot_md, snapshot_json,
                 created_at, revoked_at, expires_at`,
      [userId, token, threadId, snapshotMd, JSON.stringify(snapshotJson ?? {})],
    );
    const row = res.rows[0];
    if (row === undefined) {
      throw new Error("failed to create share link");
    }
    return toShare(row);
  }

  async findShareByToken(token: string): Promise<ShareRow | null> {
    const res = await this.pool.query<ShareDbRow>(
      `SELECT token, user_id, thread_id, snapshot_md, snapshot_json,
              created_at, revoked_at, expires_at
       FROM share_links WHERE token = $1`,
      [token],
    );
    const row = res.rows[0];
    return row === undefined ? null : toShare(row);
  }

  async listShares(userId: string): Promise<ShareRow[]> {
    const res = await this.pool.query<ShareDbRow>(
      `SELECT token, user_id, thread_id, snapshot_md, snapshot_json,
              created_at, revoked_at, expires_at
       FROM share_links
       WHERE user_id = $1
         AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > now())
       ORDER BY created_at DESC`,
      [userId],
    );
    return res.rows.map(toShare);
  }

  async revokeShare(token: string, userId: string): Promise<ShareRow | null> {
    const res = await this.pool.query<ShareDbRow>(
      `UPDATE share_links
       SET revoked_at = COALESCE(revoked_at, now())
       WHERE token = $1 AND user_id = $2
       RETURNING token, user_id, thread_id, snapshot_md, snapshot_json,
                 created_at, revoked_at, expires_at`,
      [token, userId],
    );
    const row = res.rows[0];
    return row === undefined ? null : toShare(row);
  }
}
