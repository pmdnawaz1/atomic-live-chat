import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Success-criterion guard: provider API keys must never be accepted or stored
// server-side. The schema is the first line of defence: no migration may ever
// introduce a column (or JSON default) that could hold them.
const FORBIDDEN = /apikeys?/i;

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, "..", "migrations");
const srcDir = path.resolve(here, "..", "src");

async function tsFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await tsFiles(full)));
    } else if (entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("no apiKeys server-side", () => {
  it("no migration schema mentions api keys", async () => {
    const files = (await readdir(migrationsDir)).filter((f) =>
      f.endsWith(".sql"),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      expect(sql, `migration ${file} must not reference api keys`).not.toMatch(
        FORBIDDEN,
      );
    }
  });

  it("no server source references api keys", async () => {
    for (const file of await tsFiles(srcDir)) {
      const src = await readFile(file, "utf8");
      expect(src, `${file} must not reference api keys`).not.toMatch(FORBIDDEN);
    }
  });
});
