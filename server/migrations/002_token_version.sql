-- 002_token_version: let a password change revoke outstanding access tokens.
-- JWTs carry the user's token_version (claim "tv"); authenticate rejects
-- tokens whose version no longer matches. The password route bumps this
-- column, so pre-change access tokens die immediately instead of living
-- out their TTL.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
