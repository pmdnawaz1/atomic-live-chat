# server

Own-server backend: **accounts and sync only**. No inference endpoint, no
search traffic, no push infrastructure — and no provider API keys anywhere
(schema + `tests/no-apikeys.test.ts` enforce this).

## Stack choices (plan evidence gaps, resolved)

- **Migrations: plain SQL** (`migrations/*.sql` + `src/db/migrate.ts` runner
  with a `schema_migrations` table). Chosen over Prisma: zero native
  dependencies, nothing to download at install time, and the schema is small
  enough to review as SQL.
- **Password hashing (unit 2): `bcryptjs`** (pure JS, no native build step),
  cost factor ≥ 12, which the plan accepts as an alternative to argon2id.
- **Tokens: `@fastify/jwt`** for short-lived access tokens + opaque rotating
  refresh tokens stored hashed in `refresh_tokens` (unit 2). Password change
  revokes refresh tokens and bumps a per-user token version, invalidating
  outstanding access tokens too.

## Layout

- `src/server.ts` — entrypoint: runs migrations, then listens.
- `src/app.ts` — Fastify v5 app builder (`GET /healthz` only in unit 1;
  units 2–3 mount the routes in `API_CONTRACT.md` here).
- `src/config.ts` — env parsing (`loadConfig` is pure and testable).
- `src/db.ts` — shared `pg` pool. `src/db/migrate.ts` — SQL runner.
- `migrations/001_init.sql` — `users`, `refresh_tokens`, `sync_settings`,
  `memory_notes`, `threads`, `share_links`.
  `migrations/002_token_version.sql` — per-user token version for
  access-token revocation on password change.
- `API_CONTRACT.md` — exact REST routes/shapes/error codes units 2–4 build against.
- `tests/` — DB-free tests (health, no-API-keys guards, auth, sync/share
  routes via `app.inject`).

## Run

```sh
cp .env.example .env   # fill in DATABASE_URL and JWT_SECRET
npm install
npm run migrate
npm run dev            # or: npm run build && npm start
```

Docker: `docker build -t app-server .` (runs migrations on container start).
Needs `DATABASE_URL` and `JWT_SECRET` in the environment.

## Scripts

- `npm run typecheck` — `tsc --noEmit` (strict).
- `npm test` — `vitest run` (DB-free; route tests use `app.inject`).
- `npm run migrate` — apply pending `migrations/*.sql`.
