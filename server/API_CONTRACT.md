# Server API contract (units 2–4 build against this)

Base URL: `http://<host>:<port>` (see `PORT`/`HOST` in `.env.example`).
All timestamps are ISO-8601 UTC strings. All JSON bodies use `camelCase` keys.

## Auth

Native client: no cookies. Short-lived signed access token (default TTL
`ACCESS_TOKEN_TTL_SECONDS`, 15 min) in `Authorization: Bearer <token>`, plus a
rotating opaque refresh token stored hashed server-side and kept on-device in
`expo-secure-store`.

## Error envelope

Every error response (including the implemented 404 handler) has this shape:

```json
{ "error": { "code": "CODE", "message": "human-readable message" } }
```

Error codes used by this API:

| Code                  | HTTP | Meaning                                                  |
| --------------------- | ---- | -------------------------------------------------------- |
| `VALIDATION`          | 400  | Malformed body / failed schema validation                |
| `API_KEYS_FORBIDDEN`  | 400  | Payload contained a forbidden `apiKeys` key              |
| `EMAIL_TAKEN`         | 409  | Register email already has an account                    |
| `UNAUTHORIZED`        | 401  | Missing, expired, or invalid access token                |
| `INVALID_CREDENTIALS` | 401  | Wrong email/password (generic, no user enumeration)      |
| `INVALID_REFRESH`     | 401  | Unknown, expired, or revoked refresh token               |
| `REFRESH_REUSED`      | 401  | Refresh token reuse detected; whole token family revoked |
| `ACCOUNT_LOCKED`      | 423  | Too many failed logins; retry after `retryAfterSeconds`  |
| `NOT_FOUND`           | 404  | Unknown route or row                                     |
| `SHARE_NOT_FOUND`     | 404  | Share token unknown, revoked, or expired                 |
| `RATE_LIMITED`        | 429  | Auth-endpoint rate limit exceeded                        |
| `INTERNAL`            | 500  | Unexpected server error                                  |

## Routes

### `GET /healthz` (implemented, unit 1)

- Auth: none.
- Response `200`: `{ "ok": true }`.

### `POST /v1/auth/register` (unit 2)

- Auth: none. Rate-limited (stricter than the global 200 req/min).
- Request: `{ "email": "user@example.com", "password": "..." }` —
  password minimum 12 characters.
- Response `201`:
  `{ "user": { "id": "<uuid>", "email": "...", "createdAt": "..." }, "accessToken": "...", "refreshToken": "...", "refreshExpiresAt": "..." }`.
- Errors: `VALIDATION`, `EMAIL_TAKEN` (409), `RATE_LIMITED`.

### `POST /v1/auth/login` (unit 2)

- Auth: none. Rate-limited; repeated wrong passwords trigger `ACCOUNT_LOCKED`.
- Request: `{ "email": "...", "password": "..." }`.
- Response `200`: same shape as register.
- Errors: `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `RATE_LIMITED`.

### `POST /v1/auth/refresh` (unit 2)

- Request: `{ "refreshToken": "..." }`.
- Response `200`: `{ "accessToken": "...", "refreshToken": "...", "refreshExpiresAt": "..." }`
  (refresh token is rotated; the old one is revoked).
- Errors: `INVALID_REFRESH`, `REFRESH_REUSED` (revokes the token family).

### `POST /v1/auth/logout` (unit 2)

- Request: `{ "refreshToken": "..." }`.
- Response `200`: `{ "ok": true }` (revokes the presented refresh token).

### `POST /v1/auth/password`

- Auth: `Authorization: Bearer <access token>`.
- Request: `{ "currentPassword": "...", "newPassword": "..." }` (new password: 12+ characters, different from the current one).
- Response `200`: same session shape as login. Every existing refresh token for
  the account is revoked and outstanding access tokens are invalidated (token
  version bump), which signs out all other devices; the returned tokens
  keep this device signed in.
- Errors: `UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (**403**, wrong current
  password; deliberately not 401 so clients don't treat it as an expired
  access token), `VALIDATION`, `RATE_LIMITED`.

### `DELETE /v1/account` (unit 2)

- Auth: Bearer access token.
- Effect: deletes the user row and all owned rows in one transaction
  (`users`, `refresh_tokens`, `sync_settings`, `memory_notes`, `threads`,
  `share_links`). No soft-delete stage; deletion is immediate and total.
  (`users.deleted_at` exists in the schema but is vestigial: it is stamped
  and the row hard-deleted in the same transaction, so no soft-deleted
  state is ever readable.)
- Response `200`: `{ "ok": true, "purgedAt": "..." }`.
- Errors: `UNAUTHORIZED`.

### `GET /delete-account` (unit 2)

- Auth: none. Minimal HTML page with an in-browser account-deletion form
  (email + password, calls `DELETE /v1/account` via login + delete).
- Response `200`: `text/html`.

### Sync (unit 3)

Sync rule, everywhere: per-row `updatedAt` cursors + tombstones,
last-write-wins per thread, deletes retained as tombstones for 30 days.
Full-state push of dirty rows, pull by `since` cursor.

Device-local data that MUST NEVER be sent: `drafts`, `draftCache`,
`downloadedModelIds`, `hasOnboarded`, and `apiKeys`. Any sync or share
request body containing an `apiKeys` key anywhere is rejected with
`400 API_KEYS_FORBIDDEN` and nothing is stored.

#### `PUT /v1/sync/settings`

- Auth: Bearer.
- Request: `{ "payload": { "persona": "...", "model": "...", "provider": "..." }, "updatedAt": "..." }`.
- Response `200`: `{ "settings": { "payload": {}, "updatedAt": "..." }, "serverTime": "..." }`
  (echoes the stored row; LWW against the stored `updated_at`).

#### `PUT /v1/sync/threads`

- Auth: Bearer.
- Request: `{ "threads": [{ "id": "<client-thread-id>", "payload": {}, "updatedAt": "...", "deletedAt": "... | null" }] }`.
- Response `200`: `{ "results": [{ "id": "...", "updatedAt": "...", "applied": true }], "serverTime": "..." }`
  (`applied: false` when the server row was newer and won).

#### `PUT /v1/sync/memory`

- Auth: Bearer.
- Request: `{ "notes": [{ "id": "mem-<hex>", "content": "...", "pinned": false, "updatedAt": "...", "deletedAt": "... | null" }] }` (`id` is a content-hash `mem-<hex>` string generated client-side, not a UUID).
- Response `200`: `{ "results": [{ "id": "...", "updatedAt": "...", "applied": true }], "serverTime": "..." }`.

#### `GET /v1/sync/pull?since=<iso-timestamp>`

- Auth: Bearer. Omit `since` for a full pull.
- Response `200`:
  ```json
  {
    "settings": { "payload": {}, "updatedAt": "..." },
    "memoryNotes": [
      {
        "id": "...",
        "content": "...",
        "pinned": false,
        "updatedAt": "...",
        "deletedAt": null
      }
    ],
    "threads": [
      { "id": "...", "payload": {}, "updatedAt": "...", "deletedAt": null }
    ],
    "serverTime": "..."
  }
  ```
  Rows with non-null `deletedAt` are tombstones the client must apply as deletes.
  `serverTime` trails real time by a small grace window on purpose, so the
  next incremental pull re-fetches recently committed rows instead of
  skipping rows whose client clock ran behind; clients must treat pull
  results as idempotent.

### Share (unit 3)

#### `POST /v1/share`

- Auth: Bearer.
- Request: `{ "threadId": "<client-thread-id>" }` — server snapshots the
  thread's current payload as markdown + JSON.
- Response `201`: `{ "token": "<unguessable-token>", "url": "/s/<token>" }`.
- Errors: `NOT_FOUND` (thread unknown or deleted), `API_KEYS_FORBIDDEN`.

#### `GET /v1/share`

- Auth: Bearer (owning user).
- Response `200`: `{ "shares": [{ "token": "...", "url": "/s/<token>", "threadId": "<client-thread-id>", "createdAt": "..." }] }`
  (live links only — revoked/expired links are omitted — newest first).
- Errors: `UNAUTHORIZED`.

#### `GET /v1/share/:token` (unit 3; unit 4 uses it for import)

- Auth: none.
- Response `200`: `{ "token": "...", "snapshotMd": "...", "thread": {}, "createdAt": "..." }`.
  The app inserts `thread` as a new local thread on import.
- Errors: `SHARE_NOT_FOUND` (unknown, revoked, or expired token).

#### `DELETE /v1/share/:token` (unit 3)

- Auth: Bearer (owning user).
- Response `200`: `{ "ok": true, "revokedAt": "..." }`.
- Errors: `UNAUTHORIZED`, `SHARE_NOT_FOUND`.

#### `GET /s/:token` (unit 3)

- Auth: none. Read-only minimal HTML rendering of `snapshotMd`.
- Revoked/expired/unknown token → `404` HTML.
- Response `200`: `text/html`.
