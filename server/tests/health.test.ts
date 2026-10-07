import { describe, expect, it } from "vitest";
import { buildApp, redactLogUrl } from "../src/app.js";
import type { AppConfig } from "../src/config.js";

const cfg: AppConfig = {
  port: 3000,
  host: "127.0.0.1",
  databaseUrl: "",
  jwtSecret: "test-secret-0123456789-test-secret",
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
};

describe("GET /healthz", () => {
  it("returns { ok: true }", async () => {
    const app = await buildApp(cfg);
    try {
      const res = await app.inject({ method: "GET", url: "/healthz" });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true });
    } finally {
      await app.close();
    }
  });

  it("returns the NOT_FOUND error envelope for unknown routes", async () => {
    const app = await buildApp(cfg);
    try {
      const res = await app.inject({ method: "GET", url: "/v1/nope" });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({
        error: { code: "NOT_FOUND", message: expect.any(String) },
      });
    } finally {
      await app.close();
    }
  });
});

describe("log redaction", () => {
  it("hides share tokens and query strings", () => {
    expect(redactLogUrl("/s/abc123secret")).toBe("/s/<token>");
    expect(redactLogUrl("/v1/share/abc123secret")).toBe("/v1/share/<token>");
    expect(redactLogUrl("/v1/sync/pull?since=2026")).toBe("/v1/sync/pull");
    expect(redactLogUrl("/healthz")).toBe("/healthz");
  });
});
