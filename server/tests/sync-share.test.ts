import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { MemoryAuthStore } from "../src/auth/store.js";
import type { AppConfig } from "../src/config.js";
import { resetLoginAttempts } from "../src/routes/auth.js";
import { MemoryShareStore, MemorySyncStore } from "../src/sync/store.js";

const cfg: AppConfig = {
  port: 3000,
  host: "127.0.0.1",
  databaseUrl: "",
  jwtSecret: "test-secret-0123456789-test-secret",
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
};

let userSeq = 0;

async function withApp(
  fn: (app: FastifyInstance) => Promise<void>,
): Promise<void> {
  const app = await buildApp(cfg, {
    store: new MemoryAuthStore(),
    syncStore: new MemorySyncStore(),
    shareStore: new MemoryShareStore(),
  });
  try {
    await fn(app);
  } finally {
    await app.close();
  }
}

async function register(
  app: FastifyInstance,
): Promise<{ accessToken: string }> {
  userSeq += 1;
  const email = `sync${userSeq}@example.com`;
  const password = "correct-horse-12";
  const reg = await app.inject({
    method: "POST",
    url: "/v1/auth/register",
    payload: { email, password },
  });
  expect(reg.statusCode).toBe(201);
  return reg.json() as { accessToken: string };
}

function authHeaders(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

function expectCode(
  res: { statusCode: number; json(): unknown },
  status: number,
  code: string,
): void {
  expect(res.statusCode).toBe(status);
  const body = res.json() as { error?: { code?: unknown } };
  expect(body.error?.code).toBe(code);
}

beforeEach(() => {
  resetLoginAttempts();
});

describe("sync: settings upsert and pull-by-cursor", () => {
  it("stores settings, enforces LWW, and filters by cursor", async () => {
    await withApp(async (app) => {
      const { accessToken } = await register(app);
      const headers = authHeaders(accessToken);

      const v1 = await app.inject({
        method: "PUT",
        url: "/v1/sync/settings",
        headers,
        payload: {
          payload: { persona: "concise", model: "m1", provider: "local" },
          updatedAt: "2026-09-20T00:00:00.000Z",
        },
      });
      expect(v1.statusCode).toBe(200);

      // An older write loses: the stored row is echoed back unchanged.
      const stale = await app.inject({
        method: "PUT",
        url: "/v1/sync/settings",
        headers,
        payload: {
          payload: { persona: "stale-wins-never" },
          updatedAt: "2026-09-19T00:00:00.000Z",
        },
      });
      expect(stale.statusCode).toBe(200);
      expect(
        (stale.json() as { settings: { payload: unknown } }).settings.payload,
      ).toEqual({
        persona: "concise",
        model: "m1",
        provider: "local",
      });

      const full = await app.inject({
        method: "GET",
        url: "/v1/sync/pull",
        headers,
      });
      expect(full.statusCode).toBe(200);
      const fullBody = full.json() as {
        settings: { payload: unknown; updatedAt: string };
        serverTime: string;
      };
      expect(fullBody.settings.updatedAt).toBe("2026-09-20T00:00:00.000Z");
      expect(typeof fullBody.serverTime).toBe("string");

      // Cursor past the row hides it from incremental pulls.
      const inc = await app.inject({
        method: "GET",
        url: "/v1/sync/pull?since=2026-09-20T00:00:00.000Z",
        headers,
      });
      expect(inc.statusCode).toBe(200);
      const incBody = inc.json() as {
        settings: { payload: unknown };
        threads: unknown[];
        memoryNotes: unknown[];
      };
      expect(incBody.settings.payload).toEqual({});
      expect(incBody.threads).toEqual([]);
      expect(incBody.memoryNotes).toEqual([]);

      const bad = await app.inject({
        method: "GET",
        url: "/v1/sync/pull?since=not-a-date",
        headers,
      });
      expectCode(bad, 400, "VALIDATION");
    });
  });

  it("requires auth and validates bodies", async () => {
    await withApp(async (app) => {
      const anon = await app.inject({
        method: "PUT",
        url: "/v1/sync/settings",
        payload: { payload: {}, updatedAt: "2026-09-20T00:00:00.000Z" },
      });
      expectCode(anon, 401, "UNAUTHORIZED");

      const { accessToken } = await register(app);
      const headers = authHeaders(accessToken);
      const badDate = await app.inject({
        method: "PUT",
        url: "/v1/sync/settings",
        headers,
        payload: { payload: {}, updatedAt: "yesterday" },
      });
      expectCode(badDate, 400, "VALIDATION");
    });
  });
});

describe("sync: threads LWW convergence and tombstones", () => {
  it("newer edits win, deletes propagate, and stale writes stay lost", async () => {
    await withApp(async (app) => {
      const { accessToken } = await register(app);
      const headers = authHeaders(accessToken);

      const push = await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers,
        payload: {
          threads: [
            {
              id: "t1",
              payload: { title: "v1", messages: [] },
              updatedAt: "2026-09-20T10:00:00.000Z",
              deletedAt: null,
            },
          ],
        },
      });
      expect(push.statusCode).toBe(200);
      expect((push.json() as { results: unknown[] }).results).toEqual([
        { id: "t1", updatedAt: "2026-09-20T10:00:00.000Z", applied: true },
      ]);

      // Older concurrent edit loses.
      const stale = await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers,
        payload: {
          threads: [
            {
              id: "t1",
              payload: { title: "stale-edit" },
              updatedAt: "2026-09-20T09:00:00.000Z",
            },
          ],
        },
      });
      expect((stale.json() as { results: unknown[] }).results).toEqual([
        { id: "t1", updatedAt: "2026-09-20T10:00:00.000Z", applied: false },
      ]);

      // Delete wins once it is the newest write.
      const del = await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers,
        payload: {
          threads: [
            {
              id: "t1",
              payload: { title: "v1", messages: [] },
              updatedAt: "2026-09-20T11:00:00.000Z",
              deletedAt: "2026-09-20T11:00:00.000Z",
            },
          ],
        },
      });
      expect((del.json() as { results: unknown[] }).results).toEqual([
        { id: "t1", updatedAt: "2026-09-20T11:00:00.000Z", applied: true },
      ]);

      // A resurrect attempt with an older timestamp stays lost.
      const resurrect = await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers,
        payload: {
          threads: [
            {
              id: "t1",
              payload: { title: "back-from-the-dead" },
              updatedAt: "2026-09-20T10:30:00.000Z",
              deletedAt: null,
            },
          ],
        },
      });
      expect((resurrect.json() as { results: unknown[] }).results).toEqual([
        { id: "t1", updatedAt: "2026-09-20T11:00:00.000Z", applied: false },
      ]);

      const pull = await app.inject({
        method: "GET",
        url: "/v1/sync/pull",
        headers,
      });
      const threads = (
        pull.json() as {
          threads: Array<{ id: string; deletedAt: string | null }>;
        }
      ).threads;
      expect(threads).toHaveLength(1);
      expect(threads[0]?.id).toBe("t1");
      expect(threads[0]?.deletedAt).toBe("2026-09-20T11:00:00.000Z");
    });
  });

  it("drops tombstones older than the 30-day retention window", async () => {
    await withApp(async (app) => {
      const { accessToken } = await register(app);
      const headers = authHeaders(accessToken);
      const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
      await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers,
        payload: {
          threads: [
            { id: "old-tomb", payload: {}, updatedAt: old, deletedAt: old },
          ],
        },
      });
      const pull = await app.inject({
        method: "GET",
        url: "/v1/sync/pull",
        headers,
      });
      expect((pull.json() as { threads: unknown[] }).threads).toEqual([]);
    });
  });
});

describe("sync: memory notes", () => {
  it("upserts notes with LWW and surfaces tombstones on pull", async () => {
    await withApp(async (app) => {
      const { accessToken } = await register(app);
      const headers = authHeaders(accessToken);

      const put = await app.inject({
        method: "PUT",
        url: "/v1/sync/memory",
        headers,
        payload: {
          notes: [
            {
              id: "n1",
              content: "remember this",
              pinned: true,
              updatedAt: "2026-09-21T00:00:00.000Z",
              deletedAt: null,
            },
          ],
        },
      });
      expect(put.statusCode).toBe(200);

      const pull = await app.inject({
        method: "GET",
        url: "/v1/sync/pull",
        headers,
      });
      const notes = (
        pull.json() as {
          memoryNotes: Array<{
            id: string;
            content: string;
            pinned: boolean;
            deletedAt: null;
          }>;
        }
      ).memoryNotes;
      expect(notes).toEqual([
        {
          id: "n1",
          content: "remember this",
          pinned: true,
          updatedAt: "2026-09-21T00:00:00.000Z",
          deletedAt: null,
        },
      ]);

      const del = await app.inject({
        method: "PUT",
        url: "/v1/sync/memory",
        headers,
        payload: {
          notes: [
            {
              id: "n1",
              content: "remember this",
              pinned: true,
              updatedAt: "2026-09-21T01:00:00.000Z",
              deletedAt: "2026-09-21T01:00:00.000Z",
            },
          ],
        },
      });
      expect((del.json() as { results: unknown[] }).results).toEqual([
        { id: "n1", updatedAt: "2026-09-21T01:00:00.000Z", applied: true },
      ]);
    });
  });
});

describe("share: create / resolve / revoke / snapshot page", () => {
  it("snapshots a thread, serves it publicly, and revokes it", async () => {
    await withApp(async (app) => {
      const { accessToken } = await register(app);
      const headers = authHeaders(accessToken);

      await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers,
        payload: {
          threads: [
            {
              id: "share-me",
              payload: {
                title: "Trip plan",
                messages: [{ role: "user", content: "plan a trip" }],
              },
              updatedAt: "2026-09-22T00:00:00.000Z",
            },
          ],
        },
      });

      const created = await app.inject({
        method: "POST",
        url: "/v1/share",
        headers,
        payload: { threadId: "share-me" },
      });
      expect(created.statusCode).toBe(201);
      const { token, url } = created.json() as { token: string; url: string };
      expect(typeof token).toBe("string");
      expect(token.length).toBeGreaterThan(16);
      expect(url).toBe(`/s/${token}`);

      // Public resolve (no auth) carries the snapshot for import.
      const resolved = await app.inject({
        method: "GET",
        url: `/v1/share/${token}`,
      });
      expect(resolved.statusCode).toBe(200);
      const resolvedBody = resolved.json() as {
        token: string;
        snapshotMd: string;
        thread: { title: string };
        createdAt: string;
      };
      expect(resolvedBody.token).toBe(token);
      expect(resolvedBody.snapshotMd).toContain("Trip plan");
      expect(resolvedBody.thread.title).toBe("Trip plan");

      // Read-only HTML page renders the snapshot.
      const page = await app.inject({ method: "GET", url: `/s/${token}` });
      expect(page.statusCode).toBe(200);
      expect(page.headers["content-type"]).toContain("text/html");
      expect(page.body).toContain("Trip plan");
    });
  });

  it("snapshots a node-tree thread payload and renders code blocks correctly", async () => {
    await withApp(async (app) => {
      const { accessToken } = await register(app);
      const headers = authHeaders(accessToken);

      await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers,
        payload: {
          threads: [
            {
              id: "tree-thread",
              payload: {
                title: "Tree Chat",
                personaId: "general",
                modelId: "m1",
                nodes: {
                  n1: {
                    id: "n1",
                    parentId: null,
                    childIds: ["n2"],
                    role: "user",
                    content: "Hello tree",
                    createdAt: 100,
                  },
                  n2: {
                    id: "n2",
                    parentId: "n1",
                    childIds: [],
                    role: "assistant",
                    content: "```ts\nconsole.log(1);\n```",
                    createdAt: 200,
                  },
                },
                rootIds: ["n1"],
                activeLeafId: "n2",
                createdAt: 100,
                updatedAt: 200,
              },
              updatedAt: "2026-09-22T00:00:00.000Z",
            },
          ],
        },
      });

      const created = await app.inject({
        method: "POST",
        url: "/v1/share",
        headers,
        payload: { threadId: "tree-thread" },
      });
      expect(created.statusCode).toBe(201);
      const { token } = created.json() as { token: string };

      const resolved = await app.inject({
        method: "GET",
        url: `/v1/share/${token}`,
      });
      expect(resolved.statusCode).toBe(200);
      const body = resolved.json() as { snapshotMd: string };
      expect(body.snapshotMd).toContain("# Tree Chat");
      expect(body.snapshotMd).toContain("## user");
      expect(body.snapshotMd).toContain("Hello tree");
      expect(body.snapshotMd).toContain("## assistant");

      const page = await app.inject({ method: "GET", url: `/s/${token}` });
      expect(page.statusCode).toBe(200);
      expect(page.body).toContain("<h2>user</h2>");
      expect(page.body).toContain("<pre><code>console.log(1);</code></pre>");

      const revoked = await app.inject({
        method: "DELETE",
        url: `/v1/share/${token}`,
        headers,
      });
      expect(revoked.statusCode).toBe(200);
      expect((revoked.json() as { ok: boolean }).ok).toBe(true);

      const gone = await app.inject({
        method: "GET",
        url: `/v1/share/${token}`,
      });
      expectCode(gone, 404, "SHARE_NOT_FOUND");
      const gonePage = await app.inject({ method: "GET", url: `/s/${token}` });
      expect(gonePage.statusCode).toBe(404);
      expect(gonePage.headers["content-type"]).toContain("text/html");
    });
  });

  it("rejects unknown threads and other owners' tokens", async () => {
    await withApp(async (app) => {
      const owner = await register(app);
      const stranger = await register(app);

      const missing = await app.inject({
        method: "POST",
        url: "/v1/share",
        headers: authHeaders(owner.accessToken),
        payload: { threadId: "nope" },
      });
      expectCode(missing, 404, "NOT_FOUND");

      await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers: authHeaders(owner.accessToken),
        payload: {
          threads: [
            {
              id: "t",
              payload: { title: "t" },
              updatedAt: "2026-09-22T00:00:00.000Z",
            },
          ],
        },
      });
      const created = await app.inject({
        method: "POST",
        url: "/v1/share",
        headers: authHeaders(owner.accessToken),
        payload: { threadId: "t" },
      });
      const { token } = created.json() as { token: string };

      const foreign = await app.inject({
        method: "DELETE",
        url: `/v1/share/${token}`,
        headers: authHeaders(stranger.accessToken),
      });
      expectCode(foreign, 404, "SHARE_NOT_FOUND");

      const unknown = await app.inject({
        method: "GET",
        url: "/v1/share/does-not-exist",
      });
      expectCode(unknown, 404, "SHARE_NOT_FOUND");
    });
  });
});

describe("negative: provider keys are never accepted or stored", () => {
  it("rejects apiKeys anywhere in sync/share bodies and stores nothing", async () => {
    await withApp(async (app) => {
      const { accessToken } = await register(app);
      const headers = authHeaders(accessToken);

      const settingsBad = await app.inject({
        method: "PUT",
        url: "/v1/sync/settings",
        headers,
        payload: {
          payload: { persona: "x", apiKeys: { openai: "sk-secret" } },
          updatedAt: "2026-09-22T00:00:00.000Z",
        },
      });
      expectCode(settingsBad, 400, "API_KEYS_FORBIDDEN");

      const threadsBad = await app.inject({
        method: "PUT",
        url: "/v1/sync/threads",
        headers,
        payload: {
          threads: [
            {
              id: "evil",
              payload: { title: "evil", nested: { apiKeys: ["sk-secret"] } },
              updatedAt: "2026-09-22T00:00:00.000Z",
            },
          ],
        },
      });
      expectCode(threadsBad, 400, "API_KEYS_FORBIDDEN");

      const memoryBad = await app.inject({
        method: "PUT",
        url: "/v1/sync/memory",
        headers,
        payload: {
          notes: [
            {
              id: "evil-note",
              content: "x",
              pinned: false,
              updatedAt: "2026-09-22T00:00:00.000Z",
            },
          ],
          apiKeys: { anthropic: "sk-secret" },
        },
      });
      expectCode(memoryBad, 400, "API_KEYS_FORBIDDEN");

      // Nothing from the rejected writes is visible on pull.
      const pull = await app.inject({
        method: "GET",
        url: "/v1/sync/pull",
        headers,
      });
      expect(pull.statusCode).toBe(200);
      expect(JSON.stringify(pull.json())).not.toContain("apiKeys");
      expect(JSON.stringify(pull.json())).not.toContain("sk-secret");
      const body = pull.json() as {
        threads: unknown[];
        memoryNotes: unknown[];
      };
      expect(body.threads).toEqual([]);
      expect(body.memoryNotes).toEqual([]);
    });
  });
});
