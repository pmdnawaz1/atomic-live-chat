import { createRequire } from "node:module";

// bcryptjs is CJS-only; load it via createRequire so this file typechecks
// under `module: NodeNext` without relying on esModuleInterop.
const require = createRequire(import.meta.url);

interface BcryptLike {
  genSalt(rounds: number): Promise<string>;
  hash(data: string, salt: string): Promise<string>;
  compare(data: string, encrypted: string): Promise<boolean>;
}

const bcrypt = require("bcryptjs") as BcryptLike;

// Plan-accepted alternative to argon2id: pure-JS bcrypt with cost >= 12
// (no native build step; see server/README.md).
const COST = 12;

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(COST);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
