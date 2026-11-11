import { randomUUID } from "node:crypto";
import { Pool } from "pg";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
  // Bumped on password change; access tokens carry this version and
  // authenticate rejects tokens whose version no longer matches.
  tokenVersion: number;
}

export interface RefreshRecord {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAtMs: number;
  revokedAtMs: number | null;
}

export interface NewRefreshInput {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAtMs: number;
}

// Persistence boundary for unit 2 (auth + account deletion). Route tests
// run DB-free against MemoryAuthStore; production uses PgAuthStore.
export interface AuthStore {
  // Returns null when the email is already taken.
  createUser(email: string, passwordHash: string): Promise<UserRecord | null>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  addRefreshToken(input: NewRefreshInput): Promise<RefreshRecord>;
  findRefreshToken(tokenHash: string): Promise<RefreshRecord | null>;
  revokeRefreshToken(id: string): Promise<void>;
  revokeRefreshFamily(familyId: string): Promise<void>;
  // Forgets a single token row. Used by logout so that a logged-out token
  // reads as INVALID_REFRESH afterwards; rotation keeps revoked rows around
  // instead so reuse can be detected (REFRESH_REUSED).
  removeRefreshToken(id: string): Promise<void>;
  updatePasswordHash(userId: string, passwordHash: string): Promise<void>;
  // Bumps the user's token version, immediately invalidating outstanding
  // access tokens. Returns the new version for the fresh session.
  revokeUserAccessTokens(userId: string): Promise<number>;
  // Revokes every refresh token the user holds (sign out all devices).
  revokeUserRefreshTokens(userId: string): Promise<void>;
  // Deletes the user row plus every row owned by the user across all
  // tables. Returns false when the user does not exist.
  purgeUser(userId: string): Promise<boolean>;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
  token_version: number;
}

interface RefreshRow {
  id: string;
  user_id: string;
  family_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
}

function toUser(r: UserRow): UserRecord {
  return {
    id: r.id,
    email: r.email,
    passwordHash: r.password_hash,
    createdAt: r.created_at.toISOString(),
    tokenVersion: r.token_version,
  };
}

function toRefresh(r: RefreshRow): RefreshRecord {
  return {
    id: r.id,
    userId: r.user_id,
    familyId: r.family_id,
    tokenHash: r.token_hash,
    expiresAtMs: r.expires_at.getTime(),
    revokedAtMs: r.revoked_at === null ? null : r.revoked_at.getTime(),
  };
}

export class PgAuthStore implements AuthStore {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    // Lazy: the pool only connects on first query, so unit tests that never
    // touch auth can construct this with an empty URL.
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async createUser(
    email: string,
    passwordHash: string,
  ): Promise<UserRecord | null> {
    const res = await this.pool.query<UserRow>(
      `INSERT INTO users (email, password_hash) VALUES ($1, $2)
       ON CONFLICT (email) DO NOTHING
       RETURNING id, email, password_hash, created_at, token_version`,
      [email, passwordHash],
    );
    const row = res.rows[0];
    return row === undefined ? null : toUser(row);
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const res = await this.pool.query<UserRow>(
      `SELECT id, email, password_hash, created_at, token_version FROM users
       WHERE email = $1 AND deleted_at IS NULL`,
      [email],
    );
    const row = res.rows[0];
    return row === undefined ? null : toUser(row);
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const res = await this.pool.query<UserRow>(
      `SELECT id, email, password_hash, created_at, token_version FROM users
       WHERE id = $1 AND deleted_at IS NULL`,
      [id],
    );
    const row = res.rows[0];
    return row === undefined ? null : toUser(row);
  }

  async addRefreshToken(input: NewRefreshInput): Promise<RefreshRecord> {
    const res = await this.pool.query<RefreshRow>(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
       VALUES ($1, $2, $3, to_timestamp($4 / 1000.0))
       RETURNING id, user_id, family_id, token_hash, expires_at, revoked_at`,
      [input.userId, input.familyId, input.tokenHash, input.expiresAtMs],
    );
    const row = res.rows[0];
    if (row === undefined) {
      throw new Error("failed to store refresh token");
    }
    return toRefresh(row);
  }

  async findRefreshToken(tokenHash: string): Promise<RefreshRecord | null> {
    const res = await this.pool.query<RefreshRow>(
      `SELECT id, user_id, family_id, token_hash, expires_at, revoked_at
       FROM refresh_tokens WHERE token_hash = $1`,
      [tokenHash],
    );
    const row = res.rows[0];
    return row === undefined ? null : toRefresh(row);
  }

  async revokeRefreshToken(id: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1`,
      [id],
    );
  }

  async revokeRefreshFamily(familyId: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE family_id = $1`,
      [familyId],
    );
  }

  async removeRefreshToken(id: string): Promise<void> {
    await this.pool.query(`DELETE FROM refresh_tokens WHERE id = $1`, [id]);
  }

  async updatePasswordHash(
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    await this.pool.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [
      userId,
      passwordHash,
    ]);
  }

  async revokeUserAccessTokens(userId: string): Promise<number> {
    const res = await this.pool.query<{ token_version: number }>(
      `UPDATE users SET token_version = token_version + 1 WHERE id = $1
       RETURNING token_version`,
      [userId],
    );
    const row = res.rows[0];
    if (row === undefined) {
      throw new Error("unknown user");
    }
    return row.token_version;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1`,
      [userId],
    );
  }

  async purgeUser(userId: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE id = $1`,
        [userId],
      );
      if (existing.rowCount !== 1) {
        await client.query("ROLLBACK");
        return false;
      }
      // Mark, then remove every row owned by the user. Foreign keys also
      // carry ON DELETE CASCADE; the explicit deletes keep this correct
      // even if cascade rules ever change.
      // users.deleted_at is vestigial, not a soft-delete stage: it is stamped
      // here and the row is hard-deleted below in the same transaction, so no
      // soft-deleted state is ever readable (see API_CONTRACT.md).
      await client.query(`UPDATE users SET deleted_at = now() WHERE id = $1`, [
        userId,
      ]);
      await client.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [
        userId,
      ]);
      await client.query(`DELETE FROM sync_settings WHERE user_id = $1`, [
        userId,
      ]);
      await client.query(`DELETE FROM memory_notes WHERE user_id = $1`, [
        userId,
      ]);
      await client.query(`DELETE FROM threads WHERE user_id = $1`, [userId]);
      await client.query(`DELETE FROM share_links WHERE user_id = $1`, [
        userId,
      ]);
      await client.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await client.query("COMMIT");
      return true;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
}

export class MemoryAuthStore implements AuthStore {
  private readonly users = new Map<string, UserRecord>();
  private readonly usersByEmail = new Map<string, string>();
  private readonly refreshByHash = new Map<string, RefreshRecord>();

  async createUser(
    email: string,
    passwordHash: string,
  ): Promise<UserRecord | null> {
    if (this.usersByEmail.has(email)) {
      return null;
    }
    const user: UserRecord = {
      id: randomUUID(),
      email,
      passwordHash,
      createdAt: new Date().toISOString(),
      tokenVersion: 0,
    };
    this.users.set(user.id, user);
    this.usersByEmail.set(email, user.id);
    return user;
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const id = this.usersByEmail.get(email);
    if (id === undefined) {
      return null;
    }
    return this.users.get(id) ?? null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
  }

  async addRefreshToken(input: NewRefreshInput): Promise<RefreshRecord> {
    const rec: RefreshRecord = {
      id: randomUUID(),
      userId: input.userId,
      familyId: input.familyId,
      tokenHash: input.tokenHash,
      expiresAtMs: input.expiresAtMs,
      revokedAtMs: null,
    };
    this.refreshByHash.set(rec.tokenHash, rec);
    return rec;
  }

  async findRefreshToken(tokenHash: string): Promise<RefreshRecord | null> {
    return this.refreshByHash.get(tokenHash) ?? null;
  }

  async revokeRefreshToken(id: string): Promise<void> {
    for (const rec of this.refreshByHash.values()) {
      if (rec.id === id && rec.revokedAtMs === null) {
        rec.revokedAtMs = Date.now();
      }
    }
  }

  async revokeRefreshFamily(familyId: string): Promise<void> {
    const now = Date.now();
    for (const rec of this.refreshByHash.values()) {
      if (rec.familyId === familyId && rec.revokedAtMs === null) {
        rec.revokedAtMs = now;
      }
    }
  }

  async removeRefreshToken(id: string): Promise<void> {
    for (const [hash, rec] of this.refreshByHash) {
      if (rec.id === id) {
        this.refreshByHash.delete(hash);
      }
    }
  }

  async updatePasswordHash(
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    const user = this.users.get(userId);
    if (user !== undefined) {
      this.users.set(userId, { ...user, passwordHash });
    }
  }

  async revokeUserAccessTokens(userId: string): Promise<number> {
    const user = this.users.get(userId);
    if (user === undefined) {
      throw new Error("unknown user");
    }
    const tokenVersion = user.tokenVersion + 1;
    this.users.set(userId, { ...user, tokenVersion });
    return tokenVersion;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const now = Date.now();
    for (const rec of this.refreshByHash.values()) {
      if (rec.userId === userId && rec.revokedAtMs === null) {
        rec.revokedAtMs = now;
      }
    }
  }

  async purgeUser(userId: string): Promise<boolean> {
    const user = this.users.get(userId);
    if (user === undefined) {
      return false;
    }
    this.users.delete(userId);
    this.usersByEmail.delete(user.email);
    for (const [hash, rec] of this.refreshByHash) {
      if (rec.userId === userId) {
        this.refreshByHash.delete(hash);
      }
    }
    return true;
  }
}
