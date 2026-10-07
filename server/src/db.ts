import { Pool } from "pg";

let pool: Pool | null = null;

export function db(databaseUrl: string): Pool {
  if (pool === null) {
    pool = new Pool({ connectionString: databaseUrl });
  }
  return pool;
}

export async function closeDb(): Promise<void> {
  if (pool !== null) {
    await pool.end();
    pool = null;
  }
}
