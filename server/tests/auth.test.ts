import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { MemoryAuthStore } from "../src/auth/store.js";
import type { AppConfig } from "../src/config.js";
import { resetLoginAttempts } from "../src/routes/auth.js";

const cfg: AppConfig = {
  port: 3000,
  host: "127.0.0.1",
  databaseUrl: "",
  jwtSecret: "test-secret-0123456789-test-secret",
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
};

interface SessionBody {
  user: { id: string; email: string; createdAt: string };
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

async function withApp(
  fn: (app: FastifyInstance) => Promise<void>,
): Promise<void> {
  const app = await buildApp(cfg, { store: new MemoryAuthStore() });
  try {
    await fn(app);
  } finally {
    await app.close();
  }
}

function expectEnvelope(
  res: { statusCode: number; json(): unknown },
  code: string,
): void {
  expect(res.statusCode).toBeGreaterThanOrEqual(400);
  const body = res.json() as { error?: { code?: unknown } };
  expect(body.error?.code).toBe(code);
}

beforeEach(() => {
  resetLoginAttempts();
});

describe("auth + account deletion cycle", () => {
  it("register -> login -> refresh -> delete purges the account", async () => {
    await withApp(async (app) => {
      const email = "cycle@example.com";
      const password = "correct-horse-12";

      const reg = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email, password },
      });
      expect(reg.statusCode).toBe(201);
      const regBody = reg.json() as SessionBody;
      expect(regBody.user.email).toBe(email);
      expect(typeof regBody.accessToken).toBe("string");
      expect(typeof regBody.refreshToken).toBe("string");

      const login = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password },
      });
      expect(login.statusCode).toBe(200);
      const loginBody = login.json() as SessionBody;
      expect(loginBody.user.id).toBe(regBody.user.id);

      const refresh = await app.inject({
        method: "POST",
        url: "/v1/auth/refresh",
        payload: { refreshToken: loginBody.refreshToken },
      });
      expect(refresh.statusCode).toBe(200);
      const refreshBody = refresh.json() as {
        accessToken: string;
        refreshToken: string;
        refreshExpiresAt: string;
      };
      expect(refreshBody.refreshToken).not.toBe(loginBody.refreshToken);

      const del = await app.inject({
        method: "DELETE",
        url: "/v1/account",
        headers: { authorization: `Bearer ${refreshBody.accessToken}` },
      });
      expect(del.statusCode).toBe(200);
      const delBody = del.json() as { ok: boolean; purgedAt: string };
      expect(delBody.ok).toBe(true);
      expect(typeof delBody.purgedAt).toBe("string");

      // Account is gone: login fails and the old access token is rejected.
      const relogin = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password },
      });
      expectEnvelope(relogin, "INVALID_CREDENTIALS");

      const delAgain = await app.inject({
        method: "DELETE",
        url: "/v1/account",
        headers: { authorization: `Bearer ${refreshBody.accessToken}` },
      });
      expectEnvelope(delAgain, "UNAUTHORIZED");
    });
  });

  it("rejects duplicate registration and weak credentials", async () => {
    await withApp(async (app) => {
      const short = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email: "weak@example.com", password: "too-short" },
      });
      expectEnvelope(short, "VALIDATION");

      const first = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email: "dup@example.com", password: "long-enough-12" },
      });
      expect(first.statusCode).toBe(201);

      const dup = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email: "dup@example.com", password: "another-long-12" },
      });
      expect(dup.statusCode).toBe(409);
      expectEnvelope(dup, "EMAIL_TAKEN");
    });
  });

  it("locks the account after repeated wrong passwords", async () => {
    await withApp(async (app) => {
      const email = "lockout@example.com";
      const password = "correct-horse-12";
      const reg = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email, password },
      });
      expect(reg.statusCode).toBe(201);

      let lastStatus = 0;
      for (let i = 0; i < 5; i++) {
        const bad = await app.inject({
          method: "POST",
          url: "/v1/auth/login",
          payload: { email, password: "wrong-password-12" },
        });
        lastStatus = bad.statusCode;
        if (i < 4) {
          expectEnvelope(bad, "INVALID_CREDENTIALS");
        }
      }
      expect(lastStatus).toBe(423);

      // Even the right password is rejected while locked.
      const correct = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password },
      });
      expect(correct.statusCode).toBe(423);
      const body = correct.json() as {
        error: { code: string };
        retryAfterSeconds: unknown;
      };
      expect(body.error.code).toBe("ACCOUNT_LOCKED");
      expect(typeof body.retryAfterSeconds).toBe("number");
    });
  });

  it("counts consecutive failures, not lifetime ones", async () => {
    await withApp(async (app) => {
      const email = "window@example.com";
      const password = "correct-horse-12";
      const reg = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email, password },
      });
      expect(reg.statusCode).toBe(201);

      const badLogin = () =>
        app.inject({
          method: "POST",
          url: "/v1/auth/login",
          payload: { email, password: "wrong-password-12" },
        });

      const nowSpy = vi.spyOn(Date, "now");
      try {
        const t0 = 1_786_000_000_000;
        nowSpy.mockReturnValue(t0);
        for (let i = 0; i < 4; i++) {
          expectEnvelope(await badLogin(), "INVALID_CREDENTIALS");
        }
        // 16 minutes later the old failures no longer count: one more typo
        // is failure #1, not #5, so no lock.
        nowSpy.mockReturnValue(t0 + 16 * 60_000);
        expectEnvelope(await badLogin(), "INVALID_CREDENTIALS");
        // But rapid failures from here still lock on the 5th.
        for (let i = 0; i < 3; i++) {
          expectEnvelope(await badLogin(), "INVALID_CREDENTIALS");
        }
        const locked = await badLogin();
        expect(locked.statusCode).toBe(423);
        expectEnvelope(locked, "ACCOUNT_LOCKED");
      } finally {
        nowSpy.mockRestore();
      }
    });
  });

  it("detects refresh token reuse and revokes the family", async () => {
    await withApp(async (app) => {
      const email = "reuse@example.com";
      const password = "correct-horse-12";
      await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email, password },
      });
      const login = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password },
      });
      const first = login.json() as SessionBody;

      const rotated = await app.inject({
        method: "POST",
        url: "/v1/auth/refresh",
        payload: { refreshToken: first.refreshToken },
      });
      expect(rotated.statusCode).toBe(200);
      const second = rotated.json() as { refreshToken: string };

      // Replaying the rotated-out token triggers reuse detection.
      const reuse = await app.inject({
        method: "POST",
        url: "/v1/auth/refresh",
        payload: { refreshToken: first.refreshToken },
      });
      expectEnvelope(reuse, "REFRESH_REUSED");

      // The whole family is revoked: the newest token no longer works either.
      const after = await app.inject({
        method: "POST",
        url: "/v1/auth/refresh",
        payload: { refreshToken: second.refreshToken },
      });
      expect(after.statusCode).toBe(401);

      // Unknown tokens are invalid, not reuse.
      const unknown = await app.inject({
        method: "POST",
        url: "/v1/auth/refresh",
        payload: {
          refreshToken: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        },
      });
      expectEnvelope(unknown, "INVALID_REFRESH");
    });
  });

  it("logout revokes the refresh token", async () => {
    await withApp(async (app) => {
      const email = "logout@example.com";
      const password = "correct-horse-12";
      await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email, password },
      });
      const login = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password },
      });
      const body = login.json() as SessionBody;

      const out = await app.inject({
        method: "POST",
        url: "/v1/auth/logout",
        payload: { refreshToken: body.refreshToken },
      });
      expect(out.statusCode).toBe(200);
      expect(out.json()).toEqual({ ok: true });

      const refresh = await app.inject({
        method: "POST",
        url: "/v1/auth/refresh",
        payload: { refreshToken: body.refreshToken },
      });
      expectEnvelope(refresh, "INVALID_REFRESH");
    });
  });

  it("serves the web deletion page", async () => {
    await withApp(async (app) => {
      const page = await app.inject({ method: "GET", url: "/delete-account" });
      expect(page.statusCode).toBe(200);
      expect(page.headers["content-type"]).toContain("text/html");
      expect(page.body).toContain("Delete account");
      expect(page.body).toContain("/v1/account");
    });
  });
});

describe("change password", () => {
  it("requires the current password, signs out other devices, keeps this one", async () => {
    await withApp(async (app) => {
      const email = "change@example.com";
      const password = "original-pass-12";
      const reg = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email, password },
      });
      const deviceA = reg.json() as SessionBody;
      const login = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password },
      });
      const deviceB = login.json() as SessionBody;
      const auth = { authorization: `Bearer ${deviceA.accessToken}` };

      const wrong = await app.inject({
        method: "POST",
        url: "/v1/auth/password",
        headers: auth,
        payload: {
          currentPassword: "not-the-password",
          newPassword: "brand-new-pass-12",
        },
      });
      expect(wrong.statusCode).toBe(403);
      expectEnvelope(wrong, "INVALID_CREDENTIALS");

      const weak = await app.inject({
        method: "POST",
        url: "/v1/auth/password",
        headers: auth,
        payload: { currentPassword: password, newPassword: "short" },
      });
      expectEnvelope(weak, "VALIDATION");

      const ok = await app.inject({
        method: "POST",
        url: "/v1/auth/password",
        headers: auth,
        payload: {
          currentPassword: password,
          newPassword: "brand-new-pass-12",
        },
      });
      expect(ok.statusCode).toBe(200);
      const fresh = ok.json() as SessionBody;
      expect(fresh.user.email).toBe(email);

      // Other device's refresh token is dead; the fresh one works.
      const oldRefresh = await app.inject({
        method: "POST",
        url: "/v1/auth/refresh",
        payload: { refreshToken: deviceB.refreshToken },
      });
      expect(oldRefresh.statusCode).toBe(401);
      const newRefresh = await app.inject({
        method: "POST",
        url: "/v1/auth/refresh",
        payload: { refreshToken: fresh.refreshToken },
      });
      expect(newRefresh.statusCode).toBe(200);

      // Old password no longer logs in, new one does.
      const oldLogin = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password },
      });
      expectEnvelope(oldLogin, "INVALID_CREDENTIALS");
      const newLogin = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password: "brand-new-pass-12" },
      });
      expect(newLogin.statusCode).toBe(200);
    });
  });

  it("revokes outstanding access tokens on password change", async () => {
    await withApp(async (app) => {
      const email = "revoke-access@example.com";
      const password = "original-pass-12";
      const reg = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email, password },
      });
      const deviceA = reg.json() as SessionBody;
      const login = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        payload: { email, password },
      });
      const deviceB = login.json() as SessionBody;

      const ok = await app.inject({
        method: "POST",
        url: "/v1/auth/password",
        headers: { authorization: `Bearer ${deviceA.accessToken}` },
        payload: {
          currentPassword: password,
          newPassword: "brand-new-pass-12",
        },
      });
      expect(ok.statusCode).toBe(200);
      const fresh = ok.json() as SessionBody;

      // Probe: a wrong current password is 403 when the token authenticates,
      // 401 when it does not. Both pre-change access tokens must be dead even
      // though their TTL has not expired; the fresh one must work.
      const probe = (token: string) =>
        app.inject({
          method: "POST",
          url: "/v1/auth/password",
          headers: { authorization: `Bearer ${token}` },
          payload: {
            currentPassword: "wrong-on-purpose",
            newPassword: "another-new-pass-12",
          },
        });
      expectEnvelope(await probe(deviceA.accessToken), "UNAUTHORIZED");
      expectEnvelope(await probe(deviceB.accessToken), "UNAUTHORIZED");
      const freshProbe = await probe(fresh.accessToken);
      expect(freshProbe.statusCode).toBe(403);
      expectEnvelope(freshProbe, "INVALID_CREDENTIALS");
    });
  });

  it("rejects unauthenticated requests", async () => {
    await withApp(async (app) => {
      const res = await app.inject({
        method: "POST",
        url: "/v1/auth/password",
        payload: { currentPassword: "x", newPassword: "brand-new-pass-12" },
      });
      expect(res.statusCode).toBe(401);
    });
  });
});
