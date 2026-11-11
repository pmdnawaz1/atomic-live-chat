// Sync API (unit 3): settings / threads / memory upsert plus pull-by-cursor.
//
// Rule: per-row updatedAt cursors + tombstones, last-write-wins per row,
// deletes retained as tombstones for 30 days. Full-state push of dirty rows,
// pull by `since` cursor. Bodies containing the forbidden provider-keys
// field are rejected before anything is stored.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  forbiddenError,
  hasForbiddenKey,
  isRecord,
  parseIsoMs,
  toIso,
  validationError,
} from "../sync/guards.js";
import type { SyncStore } from "../sync/store.js";

const EPOCH_ISO = "1970-01-01T00:00:00.000Z";

// Pull-cursor overlap. Rows carry client-generated updatedAt, so a row
// committed after our SELECT can still have an updatedAt older than the
// cursor; handing back bare nowMs would skip it on every later pull.
// Returning a cursor GRACE in the past re-fetches the recent window instead;
// merges are idempotent LWW, so the duplicates are harmless.
const PULL_CURSOR_GRACE_MS = 60_000;

async function requireUser(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<string | null> {
  const userId = request.authUserId;
  if (userId === undefined) {
    await reply.code(401).send({
      error: {
        code: "UNAUTHORIZED",
        message: "Missing, expired, or invalid access token",
      },
    });
    return null;
  }
  return userId;
}

interface ParsedRow {
  id: string;
  updatedAtMs: number;
  deletedAtMs: number | null;
}

// Shared id/updatedAt/deletedAt parsing for threads and memory rows.
function parseRowIdentity(item: unknown): ParsedRow | null {
  if (!isRecord(item)) {
    return null;
  }
  const id = item["id"];
  const updatedAtMs = parseIsoMs(item["updatedAt"]);
  if (typeof id !== "string" || id === "" || updatedAtMs === null) {
    return null;
  }
  const rawDeleted = item["deletedAt"];
  let deletedAtMs: number | null = null;
  if (rawDeleted !== undefined && rawDeleted !== null) {
    deletedAtMs = parseIsoMs(rawDeleted);
    if (deletedAtMs === null) {
      return null;
    }
  }
  return { id, updatedAtMs, deletedAtMs };
}

export function syncRoutes(store: SyncStore) {
  return async function (app: FastifyInstance): Promise<void> {
    // PUT /v1/sync/settings — LWW against the stored updated_at; the
    // response echoes whichever row won.
    app.put(
      "/settings",
      { preHandler: [app.authenticate] },
      async (request, reply) => {
        const userId = await requireUser(request, reply);
        if (userId === null) {
          return;
        }
        if (hasForbiddenKey(request.body)) {
          await reply.code(400).send(forbiddenError());
          return;
        }
        const body = request.body;
        if (!isRecord(body) || !isRecord(body["payload"])) {
          await reply
            .code(400)
            .send(
              validationError(
                "Body must be { payload: {...}, updatedAt: <iso> }",
              ),
            );
          return;
        }
        const updatedAtMs = parseIsoMs(body["updatedAt"]);
        if (updatedAtMs === null) {
          await reply
            .code(400)
            .send(validationError("updatedAt must be an ISO-8601 string"));
          return;
        }
        const res = await store.putSettings(
          userId,
          body["payload"],
          updatedAtMs,
        );
        await reply.code(200).send({
          settings: {
            payload: res.row.payload,
            updatedAt: toIso(res.row.updatedAtMs),
          },
          serverTime: toIso(Date.now()),
        });
      },
    );

    // PUT /v1/sync/threads — per-thread LWW; applied:false marks rows where
    // the server copy was newer and won.
    app.put(
      "/threads",
      { preHandler: [app.authenticate] },
      async (request, reply) => {
        const userId = await requireUser(request, reply);
        if (userId === null) {
          return;
        }
        if (hasForbiddenKey(request.body)) {
          await reply.code(400).send(forbiddenError());
          return;
        }
        const body = request.body;
        if (!isRecord(body) || !Array.isArray(body["threads"])) {
          await reply
            .code(400)
            .send(
              validationError(
                "Body must be { threads: [{ id, payload, updatedAt, deletedAt? }] }",
              ),
            );
          return;
        }
        const results: Array<{
          id: string;
          updatedAt: string;
          applied: boolean;
        }> = [];
        for (const item of body["threads"]) {
          const parsed = parseRowIdentity(item);
          if (
            parsed === null ||
            !isRecord((item as Record<string, unknown>)["payload"])
          ) {
            await reply
              .code(400)
              .send(
                validationError(
                  "Each thread needs { id: <string>, payload: {...}, updatedAt: <iso>, deletedAt?: <iso|null> }",
                ),
              );
            return;
          }
          const payload = (item as Record<string, unknown>)[
            "payload"
          ] as Record<string, unknown>;
          const res = await store.putThread(
            userId,
            parsed.id,
            payload,
            parsed.updatedAtMs,
            parsed.deletedAtMs,
          );
          results.push({
            id: parsed.id,
            updatedAt: toIso(res.row.updatedAtMs),
            applied: res.applied,
          });
        }
        await reply.code(200).send({ results, serverTime: toIso(Date.now()) });
      },
    );

    // PUT /v1/sync/memory — per-note LWW, same shape as threads.
    app.put(
      "/memory",
      { preHandler: [app.authenticate] },
      async (request, reply) => {
        const userId = await requireUser(request, reply);
        if (userId === null) {
          return;
        }
        if (hasForbiddenKey(request.body)) {
          await reply.code(400).send(forbiddenError());
          return;
        }
        const body = request.body;
        if (!isRecord(body) || !Array.isArray(body["notes"])) {
          await reply
            .code(400)
            .send(
              validationError(
                "Body must be { notes: [{ id, content, pinned, updatedAt, deletedAt? }] }",
              ),
            );
          return;
        }
        const results: Array<{
          id: string;
          updatedAt: string;
          applied: boolean;
        }> = [];
        for (const item of body["notes"]) {
          const parsed = parseRowIdentity(item);
          const rec = isRecord(item) ? item : null;
          const content = rec?.["content"];
          const pinned = rec?.["pinned"];
          if (
            parsed === null ||
            typeof content !== "string" ||
            typeof pinned !== "boolean"
          ) {
            await reply
              .code(400)
              .send(
                validationError(
                  "Each note needs { id: <string>, content: <string>, pinned: <boolean>, updatedAt: <iso>, deletedAt?: <iso|null> }",
                ),
              );
            return;
          }
          const res = await store.putMemory(
            userId,
            parsed.id,
            content,
            pinned,
            parsed.updatedAtMs,
            parsed.deletedAtMs,
          );
          results.push({
            id: parsed.id,
            updatedAt: toIso(res.row.updatedAtMs),
            applied: res.applied,
          });
        }
        await reply.code(200).send({ results, serverTime: toIso(Date.now()) });
      },
    );

    // GET /v1/sync/pull?since=<iso> — omit `since` for a full pull. Rows
    // with non-null deletedAt are tombstones the client applies as deletes.
    app.get(
      "/pull",
      { preHandler: [app.authenticate] },
      async (request, reply) => {
        const userId = await requireUser(request, reply);
        if (userId === null) {
          return;
        }
        const query = request.query as { since?: unknown };
        let sinceMs: number | null = null;
        if (query.since !== undefined) {
          sinceMs = parseIsoMs(query.since);
          if (sinceMs === null) {
            await reply
              .code(400)
              .send(validationError("since must be an ISO-8601 string"));
            return;
          }
        }
        const nowMs = Date.now();
        const settings = await store.getSettings(userId);
        const [memoryRows, threadRows] = await Promise.all([
          store.listMemory(userId, sinceMs, nowMs),
          store.listThreads(userId, sinceMs, nowMs),
        ]);
        const settingsOut =
          settings !== null &&
          (sinceMs === null || settings.updatedAtMs > sinceMs)
            ? {
                payload: settings.payload,
                updatedAt: toIso(settings.updatedAtMs),
              }
            : { payload: {}, updatedAt: EPOCH_ISO };
        await reply.code(200).send({
          settings: settingsOut,
          memoryNotes: memoryRows.map((row) => ({
            id: row.id,
            content: row.content,
            pinned: row.pinned,
            updatedAt: toIso(row.updatedAtMs),
            deletedAt: row.deletedAtMs === null ? null : toIso(row.deletedAtMs),
          })),
          threads: threadRows.map((row) => ({
            id: row.id,
            payload: row.payload,
            updatedAt: toIso(row.updatedAtMs),
            deletedAt: row.deletedAtMs === null ? null : toIso(row.deletedAtMs),
          })),
          serverTime: toIso(Math.max(0, nowMs - PULL_CURSOR_GRACE_MS)),
        });
      },
    );
  };
}
