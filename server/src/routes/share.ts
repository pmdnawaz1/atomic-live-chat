// Share API (unit 3): create / resolve / revoke plus the read-only snapshot
// page. The server snapshots the thread's current payload as markdown +
// JSON under an unguessable token; unit 4 imports the JSON as a new local
// thread. Bodies containing the forbidden provider-keys field are rejected
// before anything is stored.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  forbiddenError,
  hasForbiddenKey,
  isRecord,
  toIso,
} from "../sync/guards.js";
import type { ShareRow, ShareStore, SyncStore } from "../sync/store.js";

async function shareNotFound(
  reply: FastifyReply,
  message: string,
): Promise<void> {
  await reply.code(404).send({ error: { code: "SHARE_NOT_FOUND", message } });
}

function extractMessagesFromPayload(
  payload: Record<string, unknown>,
): Array<{ role: string; content: string }> {
  // 1. Check legacy messages array
  const legacy = payload["messages"];
  if (Array.isArray(legacy) && legacy.length > 0) {
    const msgs: Array<{ role: string; content: string }> = [];
    for (const item of legacy) {
      if (isRecord(item)) {
        const role =
          typeof item["role"] === "string" ? item["role"] : "message";
        const content =
          typeof item["content"] === "string"
            ? item["content"]
            : JSON.stringify(item["content"] ?? null);
        msgs.push({ role, content });
      }
    }
    return msgs;
  }

  // 2. Check nodes object (MessageNode tree)
  const nodes = payload["nodes"];
  if (isRecord(nodes)) {
    const activeLeafId =
      typeof payload["activeLeafId"] === "string"
        ? payload["activeLeafId"]
        : null;
    const pathMsgs: Array<{ role: string; content: string }> = [];
    let currId = activeLeafId;
    const seen = new Set<string>();

    while (currId && isRecord(nodes[currId]) && !seen.has(currId)) {
      seen.add(currId);
      const node = nodes[currId] as Record<string, unknown>;
      const role = typeof node["role"] === "string" ? node["role"] : "message";
      const content =
        typeof node["content"] === "string" ? node["content"] : "";
      pathMsgs.unshift({ role, content });
      currId = typeof node["parentId"] === "string" ? node["parentId"] : null;
    }

    if (pathMsgs.length > 0) {
      return pathMsgs;
    }

    // Fallback if no activeLeafId or broken path: collect all nodes sorted by createdAt
    const allNodes: Array<{
      role: string;
      content: string;
      createdAt: number;
    }> = [];
    for (const val of Object.values(nodes)) {
      if (isRecord(val)) {
        const role = typeof val["role"] === "string" ? val["role"] : "message";
        const content =
          typeof val["content"] === "string" ? val["content"] : "";
        const createdAt =
          typeof val["createdAt"] === "number" ? val["createdAt"] : 0;
        allNodes.push({ role, content, createdAt });
      }
    }
    allNodes.sort((a, b) => a.createdAt - b.createdAt);
    return allNodes.map((n) => ({ role: n.role, content: n.content }));
  }

  return [];
}

// Best-effort markdown snapshot of a thread payload whose exact shape is
// owned by the app. Known shapes (title + role/content messages or nodes) render as
// headings; anything else falls back to a JSON block.
function buildSnapshotMd(payload: unknown): string {
  if (!isRecord(payload)) {
    return "# Shared thread\n\n(no content)\n";
  }
  const title =
    typeof payload["title"] === "string" && payload["title"] !== ""
      ? payload["title"]
      : "Shared thread";
  const lines: string[] = [`# ${title}`, ""];
  const messages = extractMessagesFromPayload(payload);
  if (messages.length > 0) {
    for (const item of messages) {
      lines.push(`## ${item.role}`, "", item.content, "");
    }
    return lines.join("\n");
  }
  lines.push("```json", JSON.stringify(payload, null, 2), "```", "");
  return lines.join("\n");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Minimal markdown subset for the read-only page: #, ##, ### headings,
// code blocks, and paragraphs. The snapshot is escaped first, so payload HTML cannot execute.
function renderSnapshotHtml(snapshotMd: string): string {
  const blocks: string[] = [];
  const lines = snapshotMd.split("\n");
  let inCodeBlock = false;
  let codeBlockLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      if (inCodeBlock) {
        blocks.push(
          `<pre><code>${escapeHtml(codeBlockLines.join("\n"))}</code></pre>`,
        );
        codeBlockLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
        codeBlockLines = [];
      }
      continue;
    }
    if (inCodeBlock) {
      codeBlockLines.push(line);
      continue;
    }
    if (trimmed === "") {
      continue;
    }
    if (trimmed.startsWith("### ")) {
      blocks.push(`<h3>${escapeHtml(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith("## ")) {
      blocks.push(`<h2>${escapeHtml(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith("# ")) {
      blocks.push(`<h1>${escapeHtml(trimmed.slice(2))}</h1>`);
    } else {
      blocks.push(`<p>${escapeHtml(trimmed)}</p>`);
    }
  }
  if (inCodeBlock) {
    blocks.push(
      `<pre><code>${escapeHtml(codeBlockLines.join("\n"))}</code></pre>`,
    );
  }
  return blocks.join("\n");
}

function sharePage(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
body { font-family: system-ui, sans-serif; max-width: 40rem; margin: 2rem auto; padding: 0 1rem; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.15rem; color: #333; }
p { line-height: 1.5; }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}

function isLive(row: ShareRow, nowMs: number): boolean {
  if (row.revokedAtMs !== null) {
    return false;
  }
  return row.expiresAtMs === null || row.expiresAtMs > nowMs;
}

export function shareRoutes(syncStore: SyncStore, shareStore: ShareStore) {
  return async function (app: FastifyInstance): Promise<void> {
    // POST /v1/share — snapshot the caller's current thread payload.
    app.post(
      "/",
      { preHandler: [app.authenticate] },
      async (request: FastifyRequest, reply: FastifyReply) => {
        const userId = request.authUserId;
        if (userId === undefined) {
          await reply.code(401).send({
            error: {
              code: "UNAUTHORIZED",
              message: "Missing, expired, or invalid access token",
            },
          });
          return;
        }
        if (hasForbiddenKey(request.body)) {
          await reply.code(400).send(forbiddenError());
          return;
        }
        const body = request.body;
        const threadId =
          isRecord(body) && typeof body["threadId"] === "string"
            ? body["threadId"]
            : "";
        if (threadId === "") {
          await reply.code(400).send({
            error: {
              code: "VALIDATION",
              message: "Body must be { threadId: <string> }",
            },
          });
          return;
        }
        const thread = await syncStore.getThread(userId, threadId);
        if (thread === null || thread.deletedAtMs !== null) {
          await reply.code(404).send({
            error: { code: "NOT_FOUND", message: "Unknown thread" },
          });
          return;
        }
        if (hasForbiddenKey(thread.payload)) {
          await reply.code(400).send(forbiddenError());
          return;
        }
        const created = await shareStore.createShare(
          userId,
          threadId,
          buildSnapshotMd(thread.payload),
          thread.payload,
        );
        await reply
          .code(201)
          .send({ token: created.token, url: `/s/${created.token}` });
      },
    );

    // GET /v1/share — list the caller's live (non-revoked) links, newest
    // first, so Settings can show and revoke them.
    app.get(
      "/",
      { preHandler: [app.authenticate] },
      async (request: FastifyRequest, reply: FastifyReply) => {
        const userId = request.authUserId;
        if (userId === undefined) {
          await reply.code(401).send({
            error: {
              code: "UNAUTHORIZED",
              message: "Missing, expired, or invalid access token",
            },
          });
          return;
        }
        const shares = await shareStore.listShares(userId);
        await reply.code(200).send({
          shares: shares.map((row) => ({
            token: row.token,
            url: `/s/${row.token}`,
            threadId: row.threadId,
            createdAt: toIso(row.createdAtMs),
          })),
        });
      },
    );

    // GET /v1/share/:token — public resolve for in-app import.
    app.get("/:token", async (request, reply) => {
      const params = request.params as { token?: unknown };
      const token = typeof params.token === "string" ? params.token : "";
      if (token === "") {
        await shareNotFound(reply, "Unknown share token");
        return;
      }
      const row = await shareStore.findShareByToken(token);
      if (row === null || !isLive(row, Date.now())) {
        await shareNotFound(
          reply,
          "Share link is unknown, revoked, or expired",
        );
        return;
      }
      await reply.code(200).send({
        token: row.token,
        snapshotMd: row.snapshotMd,
        thread: row.snapshotJson,
        createdAt: toIso(row.createdAtMs),
      });
    });

    // DELETE /v1/share/:token — revoke an owned link.
    app.delete(
      "/:token",
      { preHandler: [app.authenticate] },
      async (request, reply) => {
        const userId = request.authUserId;
        if (userId === undefined) {
          await reply.code(401).send({
            error: {
              code: "UNAUTHORIZED",
              message: "Missing, expired, or invalid access token",
            },
          });
          return;
        }
        const params = request.params as { token?: unknown };
        const token = typeof params.token === "string" ? params.token : "";
        if (token === "") {
          await shareNotFound(reply, "Unknown share token");
          return;
        }
        const revoked = await shareStore.revokeShare(token, userId);
        if (revoked === null || revoked.revokedAtMs === null) {
          await shareNotFound(
            reply,
            "Share link is unknown, revoked, or expired",
          );
          return;
        }
        await reply
          .code(200)
          .send({ ok: true, revokedAt: toIso(revoked.revokedAtMs) });
      },
    );
  };
}

// GET /s/:token — public read-only snapshot page (no auth by design).
export function sharePageRoutes(shareStore: ShareStore) {
  return async function (app: FastifyInstance): Promise<void> {
    app.get<{ Params: { token: string } }>(
      "/s/:token",
      async (request, reply) => {
        const token = request.params.token;
        const row = await shareStore.findShareByToken(token);
        if (row === null || !isLive(row, Date.now())) {
          await reply
            .type("text/html")
            .code(404)
            .send(
              sharePage(
                "Link unavailable",
                "<h1>This link is unavailable</h1>",
              ),
            );
          return;
        }
        await reply
          .type("text/html")
          .code(200)
          .send(sharePage("Shared thread", renderSnapshotHtml(row.snapshotMd)));
      },
    );
  };
}
