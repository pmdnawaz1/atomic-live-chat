import { createHash, randomBytes } from "node:crypto";

// Opaque refresh tokens: 256 bits of entropy, transported base64url.
// Only a SHA-256 hash is ever stored server-side, so a DB read alone
// cannot be replayed as a live token.
export function newRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
