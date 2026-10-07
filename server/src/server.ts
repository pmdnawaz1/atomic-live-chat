import { type Pool } from "pg";
import { buildApp } from "./app.js";
import { config } from "./config.js";
import { db } from "./db.js";
import { migrate, migrationsDir } from "./db/migrate.js";

async function main(): Promise<void> {
  const cfg = config();
  if (cfg.databaseUrl === "") {
    throw new Error("DATABASE_URL must be set");
  }
  const pool: Pool = db(cfg.databaseUrl);
  await migrate(pool, migrationsDir());
  const app = await buildApp(cfg, { logger: true });
  await app.listen({ port: cfg.port, host: cfg.host });
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
