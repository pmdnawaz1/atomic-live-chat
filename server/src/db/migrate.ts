import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const MIGRATIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);`;

export function migrationsDir(): string {
  // dist/db/migrate.js -> ../../migrations ; src/db/migrate.ts -> ../../migrations
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..", "migrations");
}

export async function migrate(pool: Pool, dir: string): Promise<string[]> {
  await pool.query(MIGRATIONS_TABLE_SQL);
  const applied = await pool.query<{ version: string }>(
    "SELECT version FROM schema_migrations ORDER BY version ASC",
  );
  const done = new Set(applied.rows.map((r) => r.version));
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const newlyApplied: string[] = [];
  for (const file of files) {
    const version = file.replace(/\.sql$/, "");
    if (done.has(version)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    await pool.query("BEGIN");
    try {
      await pool.query(sql);
      await pool.query("INSERT INTO schema_migrations (version) VALUES ($1)", [
        version,
      ]);
      await pool.query("COMMIT");
    } catch (err) {
      await pool.query("ROLLBACK");
      throw err;
    }
    newlyApplied.push(version);
  }
  return newlyApplied;
}

async function main(): Promise<void> {
  const databaseUrl = process.env["DATABASE_URL"] ?? "";
  if (databaseUrl === "") {
    throw new Error("DATABASE_URL must be set to run migrations");
  }
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const applied = await migrate(pool, migrationsDir());
    console.log(
      `migrations applied: ${applied.length === 0 ? "none" : applied.join(", ")}`,
    );
  } finally {
    await pool.end();
  }
}

const invokedDirectly = path.basename(process.argv[1] ?? "") === "migrate.js";
if (invokedDirectly) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  });
}
