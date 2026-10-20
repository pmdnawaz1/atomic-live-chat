import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import type { AppConfig } from "./config.js";
import { PgAuthStore, type AuthStore } from "./auth/store.js";
import { accountRoutes } from "./routes/account.js";
import { authRoutes } from "./routes/auth.js";
import { healthRoutes } from "./routes/health.js";
import { sharePageRoutes, shareRoutes } from "./routes/share.js";
import { syncRoutes } from "./routes/sync.js";
import {
  PgShareStore,
  PgSyncStore,
  type ShareStore,
  type SyncStore,
} from "./sync/store.js";

declare module "fastify" {
  interface FastifyInstance {
    authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
  }
  interface FastifyRequest {
    authUserId?: string;
  }
}

export interface BuildOptions {
  logger?: boolean;
  // Overridden in DB-free route tests (Memory*Store). Defaults to Postgres.
  store?: AuthStore;
  syncStore?: SyncStore;
  shareStore?: ShareStore;
}

export async function buildApp(
  cfg: AppConfig,
  opts: BuildOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger
      ? {
          serializers: {
            // Privacy: no client IP, port or headers in logs, and share
            // tokens (bearer secrets that sit in the URL path) are redacted.
            req: (req: { method: string; url: string }) => ({
              method: req.method,
              url: redactLogUrl(req.url),
            }),
          },
        }
      : false,
  });
  const store: AuthStore = opts.store ?? new PgAuthStore(cfg.databaseUrl);
  // Pg stores are lazy (the pool connects on first query), so constructing
  // them with an empty URL is safe for route tests that never touch sync.
  const syncStore: SyncStore =
    opts.syncStore ?? new PgSyncStore(cfg.databaseUrl);
  const shareStore: ShareStore =
    opts.shareStore ?? new PgShareStore(cfg.databaseUrl);

  await app.register(cors, { origin: false });
  await app.register(jwt, { secret: cfg.jwtSecret });
  await app.register(rateLimit, { max: 200, timeWindow: "1 minute" });

  // Bearer guard for account routes: verifies the access token and rejects
  // tokens whose user no longer exists (e.g. after account deletion) or whose
  // token version predates a password change.
  app.decorate(
    "authenticate",
    async function (
      request: FastifyRequest,
      reply: FastifyReply,
    ): Promise<void> {
      let subject: unknown = null;
      let tokenVersion: unknown = null;
      try {
        const payload = (await request.jwtVerify()) as unknown as {
          sub?: unknown;
          tv?: unknown;
        };
        subject = payload.sub;
        tokenVersion = payload.tv;
      } catch {
        await reply.code(401).send({
          error: {
            code: "UNAUTHORIZED",
            message: "Missing, expired, or invalid access token",
          },
        });
        return;
      }
      if (typeof subject !== "string") {
        await reply.code(401).send({
          error: {
            code: "UNAUTHORIZED",
            message: "Missing, expired, or invalid access token",
          },
        });
        return;
      }
      const user = await store.findUserById(subject);
      if (user === null || tokenVersion !== user.tokenVersion) {
        await reply.code(401).send({
          error: {
            code: "UNAUTHORIZED",
            message: "Missing, expired, or invalid access token",
          },
        });
        return;
      }
      request.authUserId = subject;
    },
  );

  await app.register(healthRoutes);
  await app.register(authRoutes(cfg, store), { prefix: "/v1/auth" });
  await app.register(accountRoutes(store));
  await app.register(syncRoutes(syncStore), { prefix: "/v1/sync" });
  await app.register(shareRoutes(syncStore, shareStore), {
    prefix: "/v1/share",
  });
  await app.register(sharePageRoutes(shareStore));

  app.setNotFoundHandler(async (request, reply) => {
    await reply.code(404).send({
      error: {
        code: "NOT_FOUND",
        message: `No route for ${request.method} ${request.url}`,
      },
    });
  });

  app.setErrorHandler(async (err: FastifyError, _request, reply) => {
    const status = typeof err.statusCode === "number" ? err.statusCode : 500;
    let code: string;
    if (status === 429) {
      code = "RATE_LIMITED";
    } else if (status === 401) {
      code = "UNAUTHORIZED";
    } else if (status === 400 && err.code === "FST_ERR_VALIDATION") {
      code = "VALIDATION";
    } else if (status === 500) {
      code = "INTERNAL";
    } else {
      code =
        typeof err.code === "string" && err.code !== ""
          ? err.code
          : "BAD_REQUEST";
    }
    await reply.code(status).send({ error: { code, message: err.message } });
  });

  return app;
}

/** Request URL as written to logs: share tokens replaced, query strings dropped. */
export function redactLogUrl(url: string): string {
  return url
    .split("?")[0]!
    .replace(/^\/s\/[^/]+/, "/s/<token>")
    .replace(/^\/v1\/share\/[^/]+/, "/v1/share/<token>");
}
