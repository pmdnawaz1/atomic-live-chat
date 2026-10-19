# Backend plan: accounts, sync, and share links

## Goal

Add an own-server backend that owns **accounts and sync only**. Chat inference,
search, browsing, and model weights stay on-device exactly as today. Users can
register/sign in with email + password, sync threads/settings/memory across
their devices, create shareable read-only links for a chat, and import a chat
from a link or file. API keys never leave the device.

## Success Criteria

- A user can register, sign in on two installs, and see the same threads,
  settings, persona, and pinned memory on both after sync.
- Edits on either device converge (last-write-wins per thread); deletes
  propagate and stay deleted.
- A share link opens a read-only snapshot, can be revoked, and can be imported
  as a new local thread from inside the app.
- Account deletion exists in-app (Settings) and as a web page, and purges the
  user's server rows.
- No `apiKeys` field exists anywhere server-side (schema + a test assert it);
  chat content only touches the server inside explicit sync/share payloads,
  never search traffic (there is none server-side by design).

## Context And Current Facts

- Repo layout: `app/` (Expo RN app), `docs/`, `docs/project-plan.md`; work happens on
  branch `audit/p0-gap-fixes`. No `server/` exists.
- Client state to sync already exists in stores: `app/src/store/chatStore.ts`
  (thread tree, drafts — drafts stay local-only), `settingsStore.ts` (persona,
  model, provider, `apiKeys`, downloaded flags, onboarding), `memoryStore.ts`
  (pinned notes). Export to `.md`/`.pdf` exists in `app/src/export/`.
- Locked decisions (user, this session): own Node/TS REST server (not
  Supabase/Firebase); email + password (no social login); sync everything
  except API keys; shareable links wanted.
- `docs/app-store-checklist.md` already requires in-app + web account deletion
  the day accounts ship — this plan implements both.

## Constraints And Non-goals

- Server never sees search traffic, model weights, or API keys. No inference
  endpoint, no push infrastructure, no social login, no web client beyond a
  minimal share/deletion page.
- Drafts (`drafts`, `draftCache`) and `downloadedModelIds`/`hasOnboarded` stay
  device-local and are excluded from sync payloads.
- Hosting/provisioning is out of scope; server ships with a Dockerfile and
  `.env.example`, deployment itself is a later step (assumption).

## Key Decisions

- **Stack (firm): Node 20 LTS + Fastify v5 + TypeScript.** Fastify v5 is
  current (latest v5.12.5) with first-class TypeScript support and schema
  validation. Sources: Fastify Getting Started, Node.js introduction.
- **Database (conditional — evidence gap): Postgres 15+ in Docker.**
  Migration-managed schema via Prisma or plain-SQL migrations; the
  implementing agent picks whichever installs cleanly and documents the
  choice. Prisma/OWASP pages timed out repeatedly during research, so no
  ORM or hashing library is mandated here.
- **Password hashing (conditional — evidence gap): memory-hard hash
  (argon2id preferred, bcrypt with cost ≥ 12 acceptable).** Agent confirms
  native-build viability on its machine; never MD5/SHA-only.
- **Sessions (firm shape, conditional library): short-lived signed access
  tokens + rotating refresh tokens stored hashed server-side, kept on-device
  in `expo-secure-store`.** Chat app is a native client: no cookies.
- **Sync protocol (firm): per-row `updatedAt` cursors + tombstones,**
  last-write-wins per thread, deletes retained as tombstones for 30 days.
  Full-state push of dirty rows, pull by `since` cursor. Simple, debuggable,
  no CRDTs for v1.
- **Share links (firm): unguessable token (`/s/:token`), server stores a
  markdown snapshot + thread JSON, revocable, read-only minimal HTML.**
  Import = app fetches JSON by token and inserts as a new local thread.

## Recommended Approach

New top-level `server/` (own `package.json`, TS, tests, Dockerfile). REST
`GET /healthz`, `/v1/auth/*`, `/v1/sync/*`, `/v1/share/*`, plus two minimal
HTML pages (`/s/:token`, `/delete-account`). App gets `AuthScreen`,
token storage, a sync engine with offline dirty-queue, share/import actions,
and Settings account deletion. Schema has no column for API keys by design.

## Work Plan

1. **Server scaffold + data model (blocks 2–4).** `server/` Fastify v5 + TS
   strict, Postgres + migrations, `users`, `refresh_tokens`,
   `sync_settings`, `memory_notes`, `threads` (payload JSONB, `updated_at`,
   `deleted_at`), `share_links` (token, snapshot md/json, revoked). Dockerfile,
   `.env.example`, `typecheck`/`test` scripts, CI job. Reuse: none (greenfield).
2. **Auth + account deletion (after 1).** Register/login/logout/refresh with
   rate-limited auth endpoints, argon2id-or-bcrypt (see decision), token
   rotation, `DELETE /v1/account` (soft-delete then purge), web deletion page.
   Tests: register→login→refresh→delete cycle, wrong-password lockout behavior.
3. **Sync + share API (after 1).** Upsert/pull endpoints for settings, memory,
   threads with cursor + tombstones; share create/revoke/resolve; snapshot
   HTML. Tests: LWW convergence, delete propagation, revoked-link 404, and a
   negative test asserting no `apiKeys` key is accepted or stored anywhere.
4. **App auth/sync/share UI (after 2–3 contracts exist).** `AuthScreen`
   (register/login/logout), SecureStore token storage, sync engine (push dirty
   on change + pull on start/focus, offline queue), share action on threads,
   import from link (fetch JSON → new local thread) alongside existing
   file import, Settings → Delete account, offline/error states. Reuse:
   existing stores, export utils, `SearchResultsSheet` patterns. Tests:
   extend jest suites (cursor merge, tombstone wins, apiKeys exclusion).

## Validation Plan

- Server: `npm run typecheck`, `npm test -- --ci` (auth cycle, LWW, tombstone,
  revoke-404, no-apiKeys negative test). Highest-risk step: the negative
  apiKeys test plus the two-device manual sync below.
- App: existing CI (`typecheck`, `lint`, `prettier --check`, `jest`).
- Manual, two installs: register → create thread on A → sync → visible on B;
  edit same thread on both → newer `updatedAt` wins; delete on A → gone on B
  after sync; share link → open in browser (read-only) → revoke → 404 →
  import link on B as new thread; delete account in-app → server rows purged;
  offline edits queue and flush on reconnect.
- Privacy spot-check: server logs/DB contain no search queries, no API keys.

## Risks / Rollback

- Sync conflicts beyond LWW (same-millisecond edits): accepted v1 limitation,
  documented in-app as "latest edit wins".
- Token theft on rooted devices: mitigated by short access TTL + rotation;
  refresh reuse detection revokes the family (implement in unit 2).
- Scope creep into server-side inference: explicitly out; reject in review.
- Rollback: server is additive (`server/` new dir); app gates all account UI
  behind sign-in state, signed-out app behaves exactly as today. No migration
  touches existing MMKV data except additive sync metadata.

## Open Questions

None — stack, auth, and sync scope were decided with the user; remaining
library picks are delegated conditionally with evidence gaps noted above.

## Sources

- https://fastify.dev/docs/latest/Guides/Getting-Started/
- https://nodejs.org/learn/getting-started/introduction-to-nodejs
