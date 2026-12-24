import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const release = JSON.parse(readFileSync("src/lib/release.json", "utf8"));
const apk = execFileSync("gh", [
  "release", "download", `v${release.version}`,
  "--repo", "pmdnawaz1/atomic-live-chat",
  "--pattern", release.filename, "--output", "-",
], { maxBuffer: 256 * 1024 * 1024 });
if (createHash("sha256").update(apk).digest("hex") !== release.sha256) {
  throw new Error("Release checksum mismatch");
}
mkdirSync("public/downloads", { recursive: true });
writeFileSync(`public/downloads/${release.filename}`, apk);
console.log("Verified", release.filename);
