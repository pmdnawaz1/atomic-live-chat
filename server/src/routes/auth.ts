import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AppConfig } from "../config.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import type { AuthStore, UserRecord } from "../auth/store.js";
import { hashRefreshToken, newRefreshToken } from "../auth/tokens.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 12;

// Wrong-password lockout: MAX_LOGIN_FAILURES consecutive failures lock the email
// for LOCK_SECONDS. "Consecutive" is enforced two ways: a successful login
// clears the count, and failures older than FAILURE_WINDOW_MS stop counting,
// so scattered lifetime typos (and a single typo after a served lock) never
// trigger a lock. State is per-process memory (v1 single-instance assumption).
const MAX_LOGIN_FAILURES = 5;
const LOCK_SECONDS = 900;
const FAILURE_WINDOW_MS = LOCK_SECONDS * 1000;

interface AttemptState {
  failures: number;
  lockUntilMs: number;
  lastFailureMs: number;
}

const loginAttempts = new Map<string, AttemptState>();

// Test hook: clears lockout state between isolated test cases.
export function resetLoginAttempts(): void {
  loginAttempts.clear();
}

interface CredentialsBody {
  email?: unknown;
  password?: unknown;
}

interface RefreshBody {
  refreshToken?: unknown;
}

interface ChangePasswordBody {
  currentPassword: string;
  newPassword: string;
}

const changePasswordSchema = {
  type: "object",
  required: ["currentPassword", "newPassword"],
  additionalProperties: false,
  properties: {
    currentPassword: { type: "string", minLength: 1 },
    newPassword: { type: "string", minLength: 1, maxLength: 1024 },
  },
};

const credentialsSchema = {
  type: "object",
  required: ["email", "password"],
  additionalProperties: false,
  properties: {
    email: { type: "string" },
    password: { type: "string" },
  },
};

const refreshSchema = {
  type: "object",
  required: ["refreshToken"],
  additionalProperties: false,
  properties: {
    refreshToken: { type: "string", minLength: 1 },
  },
};

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const email = value.trim().toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}

function sessionResponse(
  user: UserRecord,
  accessToken: string,
  refreshToken: string,
  refreshExpiresAt: string,
): unknown {
  return {
    user: { id: user.id, email: user.email, createdAt: user.createdAt },
    accessToken,
    refreshToken,
    refreshExpiresAt,
  };
}

async function issueSession(
  app: FastifyInstance,
  cfg: AppConfig,
  store: AuthStore,
  user: UserRecord,
  familyId: string,
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
}> {
  const refreshToken = newRefreshToken();
  const expiresAtMs = Date.now() + cfg.refreshTokenTtlDays * 86_400_000;
  await store.addRefreshToken({
    userId: user.id,
    familyId,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAtMs,
  });
  const accessToken = app.jwt.sign(
    { sub: user.id, tv: user.tokenVersion },
    { expiresIn: cfg.accessTokenTtlSeconds },
  );
  return {
    accessToken,
    refreshToken,
    refreshExpiresAt: new Date(expiresAtMs).toISOString(),
  };
}

async function sendLocked(
  reply: FastifyReply,
  retryAfterSeconds: number,
): Promise<void> {
  await reply.code(423).send({
    error: {
      code: "ACCOUNT_LOCKED",
      message: `Too many failed sign-in attempts. Retry in ${retryAfterSeconds} seconds.`,
      retryAfterSeconds,
    },
    retryAfterSeconds,
  });
}

export function authRoutes(cfg: AppConfig, store: AuthStore) {
  return async function (app: FastifyInstance): Promise<void> {
    app.post<{ Body: CredentialsBody }>(
      "/register",
      {
        schema: { body: credentialsSchema },
        config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      },
      async (
        request: FastifyRequest<{ Body: CredentialsBody }>,
        reply: FastifyReply,
      ) => {
        const email = normalizeEmail(request.body.email);
        const password =
          typeof request.body.password === "string"
            ? request.body.password
            : null;
        if (
          email === null ||
          password === null ||
          password.length < MIN_PASSWORD_LENGTH
        ) {
          await reply.code(400).send({
            error: {
              code: "VALIDATION",
              message:
                "Email must be valid and password must be at least 12 characters",
            },
          });
          return;
        }
        const user = await store.createUser(
          email,
          await hashPassword(password),
        );
        if (user === null) {
          await reply.code(409).send({
            error: {
              code: "EMAIL_TAKEN",
              message: "An account with this email already exists",
            },
          });
          return;
        }
        const session = await issueSession(app, cfg, store, user, randomUUID());
        await reply
          .code(201)
          .send(
            sessionResponse(
              user,
              session.accessToken,
              session.refreshToken,
              session.refreshExpiresAt,
            ),
          );
      },
    );

    app.post<{ Body: CredentialsBody }>(
      "/login",
      {
        schema: { body: credentialsSchema },
        config: { rateLimit: { max: 100, timeWindow: "1 minute" } },
      },
      async (
        request: FastifyRequest<{ Body: CredentialsBody }>,
        reply: FastifyReply,
      ) => {
        const raw =
          typeof request.body.email === "string"
            ? request.body.email.trim().toLowerCase()
            : "";
        const now = Date.now();
        const state = loginAttempts.get(raw);
        if (state !== undefined && state.lockUntilMs > now) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((state.lockUntilMs - now) / 1000),
          );
          await sendLocked(reply, retryAfterSeconds);
          return;
        }
        const email = EMAIL_RE.test(raw) ? raw : null;
        const password =
          typeof request.body.password === "string"
            ? request.body.password
            : "";
        const user = email === null ? null : await store.findUserByEmail(email);
        const passwordOk =
          user === null || password === ""
            ? false
            : await verifyPassword(password, user.passwordHash);
        if (!passwordOk || user === null) {
          const prior =
            state !== undefined && now - state.lastFailureMs <= FAILURE_WINDOW_MS
              ? state.failures
              : 0;
          const failures = prior + 1;
          if (failures >= MAX_LOGIN_FAILURES) {
            const lockUntilMs = now + LOCK_SECONDS * 1000;
            loginAttempts.set(raw, { failures, lockUntilMs, lastFailureMs: now });
            await sendLocked(reply, LOCK_SECONDS);
            return;
          }
          loginAttempts.set(raw, { failures, lockUntilMs: 0, lastFailureMs: now });
          await reply.code(401).send({
            error: {
              code: "INVALID_CREDENTIALS",
              message: "Wrong email or password",
            },
          });
          return;
        }
        loginAttempts.delete(raw);
        const session = await issueSession(app, cfg, store, user, randomUUID());
        await reply
          .code(200)
          .send(
            sessionResponse(
              user,
              session.accessToken,
              session.refreshToken,
              session.refreshExpiresAt,
            ),
          );
      },
    );

    app.post<{ Body: RefreshBody }>(
      "/refresh",
      {
        schema: { body: refreshSchema },
        config: { rateLimit: { max: 200, timeWindow: "1 minute" } },
      },
      async (
        request: FastifyRequest<{ Body: RefreshBody }>,
        reply: FastifyReply,
      ) => {
        const presented =
          typeof request.body.refreshToken === "string" &&
          request.body.refreshToken !== ""
            ? request.body.refreshToken
            : null;
        if (presented === null) {
          await reply.code(400).send({
            error: {
              code: "VALIDATION",
              message: "refreshToken must be a non-empty string",
            },
          });
          return;
        }
        const rec = await store.findRefreshToken(hashRefreshToken(presented));
        if (rec === null) {
          await reply.code(401).send({
            error: {
              code: "INVALID_REFRESH",
              message: "Unknown or expired refresh token",
            },
          });
          return;
        }
        if (rec.revokedAtMs !== null) {
          // Reuse of a rotated token: revoke the whole family.
          await store.revokeRefreshFamily(rec.familyId);
          await reply.code(401).send({
            error: {
              code: "REFRESH_REUSED",
              message:
                "Refresh token reuse detected; the token family was revoked",
            },
          });
          return;
        }
        if (rec.expiresAtMs <= Date.now()) {
          await store.revokeRefreshToken(rec.id);
          await reply.code(401).send({
            error: {
              code: "INVALID_REFRESH",
              message: "Unknown or expired refresh token",
            },
          });
          return;
        }
        const user = await store.findUserById(rec.userId);
        if (user === null) {
          await reply.code(401).send({
            error: {
              code: "INVALID_REFRESH",
              message: "Unknown or expired refresh token",
            },
          });
          return;
        }
        await store.revokeRefreshToken(rec.id);
        const session = await issueSession(app, cfg, store, user, rec.familyId);
        await reply.code(200).send({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          refreshExpiresAt: session.refreshExpiresAt,
        });
      },
    );

    app.post<{ Body: RefreshBody }>(
      "/logout",
      {
        schema: { body: refreshSchema },
        config: { rateLimit: { max: 200, timeWindow: "1 minute" } },
      },
      async (
        request: FastifyRequest<{ Body: RefreshBody }>,
        reply: FastifyReply,
      ) => {
        // Always 200: revoking is idempotent and the response must not reveal
        // whether a token existed.
        if (
          typeof request.body.refreshToken === "string" &&
          request.body.refreshToken !== ""
        ) {
          const rec = await store.findRefreshToken(
            hashRefreshToken(request.body.refreshToken),
          );
          if (rec !== null) {
            await store.removeRefreshToken(rec.id);
          }
        }
        await reply.code(200).send({ ok: true });
      },
    );

    // Change password. Signs out every other device (all refresh tokens are
    // revoked and outstanding access tokens are invalidated via a token
    // version bump) and returns a fresh session for this one. A wrong current
    // password is 403, not 401, so clients don't mistake it for an expired
    // access token and try to refresh.
    app.post<{ Body: ChangePasswordBody }>(
      "/password",
      {
        preHandler: [app.authenticate],
        schema: { body: changePasswordSchema },
        config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      },
      async (
        request: FastifyRequest<{ Body: ChangePasswordBody }>,
        reply: FastifyReply,
      ) => {
        const userId = request.authUserId;
        const user =
          userId === undefined ? null : await store.findUserById(userId);
        if (user === null) {
          await reply.code(401).send({
            error: {
              code: "UNAUTHORIZED",
              message: "Missing, expired, or invalid access token",
            },
          });
          return;
        }
        const { currentPassword, newPassword } = request.body;
        if (!(await verifyPassword(currentPassword, user.passwordHash))) {
          await reply.code(403).send({
            error: {
              code: "INVALID_CREDENTIALS",
              message: "Current password is incorrect",
            },
          });
          return;
        }
        if (newPassword.length < MIN_PASSWORD_LENGTH) {
          await reply.code(400).send({
            error: {
              code: "VALIDATION",
              message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters`,
            },
          });
          return;
        }
        if (newPassword === currentPassword) {
          await reply.code(400).send({
            error: {
              code: "VALIDATION",
              message: "New password must be different",
            },
          });
          return;
        }
        await store.updatePasswordHash(
          user.id,
          await hashPassword(newPassword),
        );
        await store.revokeUserRefreshTokens(user.id);
        const tokenVersion = await store.revokeUserAccessTokens(user.id);
        const session = await issueSession(
          app,
          cfg,
          store,
          { ...user, tokenVersion },
          randomUUID(),
        );
        await reply
          .code(200)
          .send(
            sessionResponse(
              user,
              session.accessToken,
              session.refreshToken,
              session.refreshExpiresAt,
            ),
          );
      },
    );
  };
}
